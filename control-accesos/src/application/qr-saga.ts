import { createHash, createHmac } from 'node:crypto';
import type { MemberEligibility, OperatorContext } from './ports.js';
export type QrSagaState = 'PREPARED' | 'PG_REGISTERED' | 'ACTIVATED' | 'COMPLETED' | 'COMPENSATING' | 'CANCELLED';
export interface QrSaga {
  _id: string; miembroId: string; oldHash: string | null; newHash?: string;
  state: QrSagaState; actor: string; activeMember?: string; createdAt: Date; updatedAt: Date;
}
export interface SagaStore {
  get(id: string): Promise<QrSaga | null>;
  prepare(id: string, member: string, hash: string, actor: string): Promise<QrSaga>;
  move(id: string, from: QrSagaState[], to: QrSagaState): Promise<QrSaga>;
  activate(id: string): Promise<QrSaga>;
  activeHash(member: string): Promise<string | null>;
}
export interface ParticipantState { sagaId: string; miembroId: string; estado: 'PENDING' | 'CONFIRMED' | 'CANCELLED'; }
export interface QrParticipant {
  status(id: string, token: string): Promise<ParticipantState | null>;
  prepare(id: string, member: string, token: string): Promise<ParticipantState>;
  cancel(id: string, member: string, token: string): Promise<ParticipantState>;
  confirm(id: string, member: string, token: string): Promise<ParticipantState>;
}
export class SagaConflict extends Error {}
export class SagaPending extends Error {}
export class SagaCancelled extends Error {}
export class SagaDefinitiveFailure extends Error {}

export class QrSagaOrchestrator {
  constructor(private readonly store: SagaStore, private readonly participant: QrParticipant,
    private readonly members: MemberEligibility, private readonly secret: string,
    // Punto de fallo solo por inyeccion interna de tests, nunca desde HTTP ni env.
    private readonly beforeActivation: () => Promise<void> = async () => {}) {
    if (secret.length < 64) throw new Error('Falta clave local de recuperacion QR.');
  }
  private code(id: string, member: string) {
    return createHmac('sha256', this.secret).update(JSON.stringify([id, member])).digest('base64url');
  }
  private validate(remote: ParticipantState | null, saga: QrSaga) {
    if (remote && (remote.sagaId !== saga._id || String(remote.miembroId) !== saga.miembroId)) throw new SagaConflict();
    return remote;
  }
  private async known(saga: QrSaga, token: string) {
    try { return this.validate(await this.participant.status(saga._id, token), saga); }
    catch (error) { if (error instanceof SagaConflict) throw error; throw new SagaPending(); }
  }
  async execute(id: string, member: string, actor: OperatorContext) {
    const qrCode = this.code(id, member);
    const hash = createHash('sha256').update(qrCode).digest('hex');
    let saga = await this.store.get(id);
    if (saga && saga.miembroId !== member) throw new SagaConflict();
    if (!saga) {
      await this.members.isEnabled(member, actor.accessToken); // Existencia, no exige habilitado.
      saga = await this.store.prepare(id, member, hash, actor.reference);
    }
    if (saga.newHash && saga.newHash !== hash) throw new SagaConflict();
    for (let step = 0; step < 12; step++) {
      if (saga.state === 'CANCELLED') throw new SagaCancelled();
      if (saga.state === 'COMPLETED') {
        if (await this.store.activeHash(member) !== hash) throw new SagaConflict();
        return { miembroId: member, qrCode, sagaId: id, estado: 'COMPLETED' };
      }
      if (saga.state === 'PREPARED' && saga.oldHash === null) {
        // Emision inicial: no existe QR que reemplazar; conserva flujo sin PostgreSQL.
        saga = await this.store.activate(id); continue;
      }
      if (saga.state === 'PREPARED') {
        let remote = await this.known(saga, actor.accessToken);
        if (!remote) {
          try { remote = this.validate(await this.participant.prepare(id, member, actor.accessToken), saga); }
          catch (error) {
            // La respuesta pudo perderse despues del commit PostgreSQL.
            remote = await this.known(saga, actor.accessToken);
            if (!remote) {
              if (error instanceof SagaDefinitiveFailure) { saga = await this.store.move(id, ['PREPARED'], 'COMPENSATING'); continue; }
              throw new SagaPending();
            }
          }
        }
        saga = await this.store.move(id, ['PREPARED'], remote?.estado === 'CANCELLED' ? 'COMPENSATING' : 'PG_REGISTERED');
        continue;
      }
      if (saga.state === 'PG_REGISTERED') {
        const remote = await this.known(saga, actor.accessToken);
        if (!remote) throw new SagaPending();
        if (remote.estado === 'CANCELLED') { saga = await this.store.move(id, ['PG_REGISTERED'], 'COMPENSATING'); continue; }
        try { await this.beforeActivation(); saga = await this.store.activate(id); }
        catch (error) {
          // CAS: si otro intento ya activo, NO se puede iniciar compensacion.
          if (!(error instanceof SagaDefinitiveFailure)) throw new SagaPending();
          saga = await this.store.move(id, ['PREPARED', 'PG_REGISTERED'], 'COMPENSATING');
        }
        continue;
      }
      if (saga.state === 'ACTIVATED') {
        let remote = await this.known(saga, actor.accessToken);
        if (!remote || remote.estado === 'CANCELLED') throw new SagaPending();
        if (remote.estado !== 'CONFIRMED') {
          try { remote = this.validate(await this.participant.confirm(id, member, actor.accessToken), saga); }
          catch { remote = await this.known(saga, actor.accessToken); }
        }
        if (remote?.estado !== 'CONFIRMED') throw new SagaPending();
        saga = await this.store.move(id, ['ACTIVATED'], 'COMPLETED'); continue;
      }
      if (saga.state === 'COMPENSATING') {
        if (saga.oldHash !== null) {
          let remote = await this.known(saga, actor.accessToken);
          if (remote?.estado === 'CONFIRMED') throw new SagaPending();
          if (remote?.estado !== 'CANCELLED') {
            try { remote = this.validate(await this.participant.cancel(id, member, actor.accessToken), saga); }
            catch { remote = await this.known(saga, actor.accessToken); }
          }
          if (remote?.estado !== 'CANCELLED') throw new SagaPending();
        }
        saga = await this.store.move(id, ['COMPENSATING'], 'CANCELLED');
      }
    }
    throw new SagaPending();
  }
}
