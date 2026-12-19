import { createHash, createHmac } from 'node:crypto';
import type { MemberEligibility, OperatorContext } from './ports.js';

export type QrSagaState =
  | 'PREPARED'
  | 'PG_REGISTERED'
  | 'ANALYTICS_RECORDED'
  | 'ACTIVATED'
  | 'COMPLETED'
  | 'COMPENSATING'
  | 'CANCELLED';

export type SimulateFailureStep = 'T2' | 'T3';

export interface SagaStepLog {
  step: string;
  service: 'MS2' | 'MS1' | 'MS3';
  status: 'OK' | 'FAILED' | 'COMPENSATED';
  detail?: string;
  at: string;
}

export interface QrSaga {
  _id: string;
  miembroId: string;
  oldHash: string | null;
  newHash?: string;
  state: QrSagaState;
  actor: string;
  activeMember?: string;
  steps?: SagaStepLog[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SagaStore {
  get(id: string): Promise<QrSaga | null>;
  prepare(id: string, member: string, hash: string, actor: string): Promise<QrSaga>;
  move(id: string, from: QrSagaState[], to: QrSagaState): Promise<QrSaga>;
  activate(id: string): Promise<QrSaga>;
  activeHash(member: string): Promise<string | null>;
  appendStep?(id: string, entry: SagaStepLog): Promise<void>;
}

export interface ParticipantState {
  sagaId: string;
  miembroId: string;
  estado: 'PENDING' | 'CONFIRMED' | 'CANCELLED';
}

export interface QrParticipant {
  status(id: string, token: string): Promise<ParticipantState | null>;
  prepare(id: string, member: string, token: string): Promise<ParticipantState>;
  cancel(id: string, member: string, token: string): Promise<ParticipantState>;
  confirm(id: string, member: string, token: string): Promise<ParticipantState>;
}

export interface AnalyticsParticipantState {
  sagaId: string;
  miembroId: string;
  estado: 'RECORDED' | 'COMPENSATED';
}

export interface AnalyticsSagaParticipant {
  status(id: string, token: string): Promise<AnalyticsParticipantState | null>;
  register(id: string, member: string, token: string): Promise<AnalyticsParticipantState>;
  compensate(id: string, member: string, token: string): Promise<AnalyticsParticipantState>;
}

export class SagaConflict extends Error {}
export class SagaPending extends Error {}
export class SagaCancelled extends Error {}
export class SagaDefinitiveFailure extends Error {}

export interface ExecuteSagaOptions {
  simulateFailureStep?: SimulateFailureStep;
}

export class QrSagaOrchestrator {
  constructor(
    private readonly store: SagaStore,
    private readonly participant: QrParticipant,
    private readonly members: MemberEligibility,
    private readonly secret: string,
    // Punto de fallo solo por inyeccion interna de tests, nunca desde env.
    private readonly beforeActivation: () => Promise<void> = async () => {},
    // Participante opcional T3 (MS3 Analítica / DynamoDB) para SAGA de 3 microservicios.
    private readonly analytics?: AnalyticsSagaParticipant
  ) {
    if (secret.length < 64) throw new Error('Falta clave local de recuperacion QR.');
  }

  private code(id: string, member: string) {
    return createHmac('sha256', this.secret).update(JSON.stringify([id, member])).digest('base64url');
  }

  private validate(remote: ParticipantState | null, saga: QrSaga) {
    if (remote && (remote.sagaId !== saga._id || String(remote.miembroId) !== saga.miembroId)) {
      throw new SagaConflict();
    }
    return remote;
  }

  private async known(saga: QrSaga, token: string) {
    try {
      return this.validate(await this.participant.status(saga._id, token), saga);
    } catch (error) {
      if (error instanceof SagaConflict) throw error;
      throw new SagaPending();
    }
  }

  private async recordStep(
    saga: QrSaga,
    step: string,
    service: 'MS2' | 'MS1' | 'MS3',
    status: 'OK' | 'FAILED' | 'COMPENSATED',
    detail?: string
  ) {
    const entry: SagaStepLog = { step, service, status, detail, at: new Date().toISOString() };
    saga.steps = [...(saga.steps ?? []), entry];
    if (this.store.appendStep) {
      await this.store.appendStep(saga._id, entry);
    }
  }

  async execute(
    id: string,
    member: string,
    actor: OperatorContext,
    options: ExecuteSagaOptions = {}
  ) {
    const qrCode = this.code(id, member);
    const hash = createHash('sha256').update(qrCode).digest('hex');
    let saga = await this.store.get(id);
    if (saga && saga.miembroId !== member) throw new SagaConflict();

    if (!saga) {
      await this.members.isEnabled(member, actor.accessToken); // Existencia, no exige habilitado.
      saga = await this.store.prepare(id, member, hash, actor.reference);
      await this.recordStep(saga, 'T1_MS2_PREPARE', 'MS2', 'OK', 'Reserva local de SAGA en MongoDB');
    }
    if (saga.newHash && saga.newHash !== hash) throw new SagaConflict();

    for (let step = 0; step < 16; step++) {
      if (saga.state === 'CANCELLED') throw new SagaCancelled();
      if (saga.state === 'COMPLETED') {
        if ((await this.store.activeHash(member)) !== hash) throw new SagaConflict();
        return {
          miembroId: member,
          qrCode,
          sagaId: id,
          estado: 'COMPLETED',
          steps: saga.steps ?? []
        };
      }

      if (saga.state === 'PREPARED' && saga.oldHash === null) {
        // Emision inicial: no existe QR que reemplazar; registra auditoría en MS3 si está configurado.
        if (this.analytics) {
          if (options.simulateFailureStep === 'T3') {
            await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'FAILED', 'Fallo simulado en T3 (MS3)');
            saga = await this.store.move(id, ['PREPARED'], 'COMPENSATING');
            continue;
          }
          try {
            await this.analytics.register(id, member, actor.accessToken);
            await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'OK', 'Auditoría inicial registrada en DynamoDB');
          } catch (error) {
            if (error instanceof SagaDefinitiveFailure) {
              await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'FAILED', error.message);
              saga = await this.store.move(id, ['PREPARED'], 'COMPENSATING');
              continue;
            }
            throw new SagaPending();
          }
        }
        saga = await this.store.activate(id);
        await this.recordStep(saga, 'T1_MS2_ACTIVATE', 'MS2', 'OK', 'QR inicial activado en MongoDB');
        continue;
      }

      // Paso T2: Registrar transición en MS1 (PostgreSQL)
      if (saga.state === 'PREPARED') {
        if (options.simulateFailureStep === 'T2') {
          await this.recordStep(saga, 'T2_MS1_PREPARE', 'MS1', 'FAILED', 'Fallo simulado en T2 (MS1)');
          saga = await this.store.move(id, ['PREPARED'], 'COMPENSATING');
          continue;
        }
        let remote = await this.known(saga, actor.accessToken);
        if (!remote) {
          try {
            remote = this.validate(await this.participant.prepare(id, member, actor.accessToken), saga);
          } catch (error) {
            remote = await this.known(saga, actor.accessToken);
            if (!remote) {
              if (error instanceof SagaDefinitiveFailure) {
                await this.recordStep(saga, 'T2_MS1_PREPARE', 'MS1', 'FAILED', error.message);
                saga = await this.store.move(id, ['PREPARED'], 'COMPENSATING');
                continue;
              }
              throw new SagaPending();
            }
          }
        }
        const nextState = remote?.estado === 'CANCELLED' ? 'COMPENSATING' : 'PG_REGISTERED';
        await this.recordStep(
          saga,
          'T2_MS1_PREPARE',
          'MS1',
          nextState === 'PG_REGISTERED' ? 'OK' : 'FAILED',
          `MS1 estado=${remote?.estado}`
        );
        saga = await this.store.move(id, ['PREPARED'], nextState);
        continue;
      }

      // Paso T3: Registrar auditoría/métrica de reemplazo en MS3 (DynamoDB)
      if (saga.state === 'PG_REGISTERED') {
        const remote = await this.known(saga, actor.accessToken);
        if (!remote) throw new SagaPending();
        if (remote.estado === 'CANCELLED') {
          saga = await this.store.move(id, ['PG_REGISTERED'], 'COMPENSATING');
          continue;
        }

        if (options.simulateFailureStep === 'T3') {
          await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'FAILED', 'Fallo simulado en T3 (MS3)');
          saga = await this.store.move(id, ['PG_REGISTERED'], 'COMPENSATING');
          continue;
        }

        if (this.analytics) {
          try {
            const analyticsState = await this.analytics.register(id, member, actor.accessToken);
            if (analyticsState.estado === 'COMPENSATED') {
              await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'FAILED', 'MS3 reportó estado COMPENSATED');
              saga = await this.store.move(id, ['PG_REGISTERED'], 'COMPENSATING');
              continue;
            }
            await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'OK', 'Reemplazo registrado en DynamoDB (MS3)');
          } catch (error) {
            if (error instanceof SagaDefinitiveFailure) {
              await this.recordStep(saga, 'T3_MS3_ANALYTICS', 'MS3', 'FAILED', error.message);
              saga = await this.store.move(id, ['PG_REGISTERED'], 'COMPENSATING');
              continue;
            }
            throw new SagaPending();
          }
          saga = await this.store.move(id, ['PG_REGISTERED'], 'ANALYTICS_RECORDED');
          continue;
        }

        // Compatibilidad si se ejecuta sin participante MS3 inyectado
        try {
          await this.beforeActivation();
          saga = await this.store.activate(id);
        } catch (error) {
          if (!(error instanceof SagaDefinitiveFailure)) throw new SagaPending();
          saga = await this.store.move(id, ['PREPARED', 'PG_REGISTERED'], 'COMPENSATING');
        }
        continue;
      }

      // Activación local en MS2 tras éxito de T2 (MS1) y T3 (MS3)
      if (saga.state === 'ANALYTICS_RECORDED') {
        const remote = await this.known(saga, actor.accessToken);
        if (!remote) throw new SagaPending();
        if (remote.estado === 'CANCELLED') {
          saga = await this.store.move(id, ['ANALYTICS_RECORDED'], 'COMPENSATING');
          continue;
        }
        try {
          await this.beforeActivation();
          saga = await this.store.activate(id);
          await this.recordStep(saga, 'T1_MS2_ACTIVATE', 'MS2', 'OK', 'Nuevo QR activado en MongoDB');
        } catch (error) {
          if (!(error instanceof SagaDefinitiveFailure)) throw new SagaPending();
          await this.recordStep(saga, 'T1_MS2_ACTIVATE', 'MS2', 'FAILED', 'Fallo definitivo al activar QR en MS2');
          saga = await this.store.move(id, ['PREPARED', 'PG_REGISTERED', 'ANALYTICS_RECORDED'], 'COMPENSATING');
        }
        continue;
      }

      // Confirmación final en MS1
      if (saga.state === 'ACTIVATED') {
        let remote = await this.known(saga, actor.accessToken);
        if (!remote || remote.estado === 'CANCELLED') throw new SagaPending();
        if (remote.estado !== 'CONFIRMED') {
          try {
            remote = this.validate(await this.participant.confirm(id, member, actor.accessToken), saga);
          } catch {
            remote = await this.known(saga, actor.accessToken);
          }
        }
        if (remote?.estado !== 'CONFIRMED') throw new SagaPending();
        await this.recordStep(saga, 'T2_MS1_CONFIRM', 'MS1', 'OK', 'Reemplazo confirmado en PostgreSQL');
        saga = await this.store.move(id, ['ACTIVATED'], 'COMPLETED');
        continue;
      }

      // Flujo de compensación: C3 (MS3 si aplica) -> C2 (MS1) -> C1 (MS2)
      if (saga.state === 'COMPENSATING') {
        if (this.analytics) {
          try {
            await this.analytics.compensate(id, member, actor.accessToken);
            await this.recordStep(saga, 'C3_MS3_COMPENSATE', 'MS3', 'COMPENSATED', 'Registro SAGA compensado en DynamoDB');
          } catch (error) {
            if (!(error instanceof SagaDefinitiveFailure)) throw new SagaPending();
          }
        }
        if (saga.oldHash !== null) {
          let remote = await this.known(saga, actor.accessToken);
          if (remote?.estado === 'CONFIRMED') throw new SagaPending();
          if (remote?.estado !== 'CANCELLED') {
            try {
              remote = this.validate(await this.participant.cancel(id, member, actor.accessToken), saga);
            } catch {
              remote = await this.known(saga, actor.accessToken);
            }
          }
          if (remote?.estado !== 'CANCELLED') throw new SagaPending();
          await this.recordStep(saga, 'C2_MS1_CANCEL', 'MS1', 'COMPENSATED', 'Reemplazo revertido/cancelado en PostgreSQL');
        }
        await this.recordStep(saga, 'C1_MS2_CANCEL', 'MS2', 'COMPENSATED', 'SAGA cancelada en MongoDB; QR previo intacto');
        saga = await this.store.move(id, ['COMPENSATING'], 'CANCELLED');
      }
    }
    throw new SagaPending();
  }
}
