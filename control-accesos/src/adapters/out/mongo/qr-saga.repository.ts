import { MongoClient, MongoServerError, type Collection } from 'mongodb';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import {
  SagaConflict,
  SagaDefinitiveFailure,
  type SagaStore,
  type QrSaga,
  type QrSagaState,
  type SagaStepLog
} from '../../../application/qr-saga.js';
interface ActiveQr { _id: string; hash: string; updatedAt: Date; updatedBy: string; }
export class MongoQrSagaStore implements SagaStore, OnModuleInit, OnModuleDestroy {
  private readonly sagas: Collection<QrSaga>;
  private readonly qrs: Collection<ActiveQr>;
  constructor(private readonly client: MongoClient, database: string) {
    this.sagas = client.db(database).collection('qr_sagas');
    this.qrs = client.db(database).collection('miembro_qr');
  }
  async onModuleInit() {
    await this.client.connect();
    await this.sagas.createIndex({ activeMember: 1 }, { name: 'un_reemplazo_pendiente_por_miembro', unique: true,
      partialFilterExpression: { activeMember: { $type: 'string' } } });
  }
  async onModuleDestroy() { await this.client.close(); }
  get(id: string) { return this.sagas.findOne({ _id: id }); }
  async activeHash(member: string) { return (await this.qrs.findOne({ _id: member }))?.hash ?? null; }
  async prepare(id: string, member: string, hash: string, actor: string) {
    const session = this.client.startSession();
    try {
      return await session.withTransaction(async () => {
        const saved = await this.sagas.findOne({ _id: id }, { session });
        if (saved) { if (saved.miembroId !== member) throw new SagaConflict(); return saved; }
        const qr = await this.qrs.findOne({ _id: member }, { session });
        const saga: QrSaga = { _id: id, miembroId: member, oldHash: qr?.hash ?? null, newHash: hash,
          actor, state: 'PREPARED', activeMember: member, createdAt: new Date(), updatedAt: new Date() };
        await this.sagas.insertOne(saga, { session }); return saga;
      }, { writeConcern: { w: 'majority', j: true } });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        const saved = await this.get(id);
        if (saved && saved.miembroId === member) return saved;
        throw new SagaConflict();
      }
      throw error;
    } finally { await session.endSession(); }
  }
  async move(id: string, from: QrSagaState[], to: QrSagaState) {
    const unset: Record<string, ''> = {};
    if (to === 'CANCELLED' || to === 'COMPLETED') unset.activeMember = '';
    if (to === 'CANCELLED') unset.newHash = '';
    const updated = await this.sagas.findOneAndUpdate({ _id: id, state: { $in: from } }, {
      $set: { state: to, updatedAt: new Date() }, ...(Object.keys(unset).length ? { $unset: unset } : {})
    }, { returnDocument: 'after', writeConcern: { w: 'majority', j: true } });
    const result = updated ?? await this.get(id);
    if (!result) throw new SagaConflict();return result;
  }
  async appendStep(id: string, entry: SagaStepLog) {
    await this.sagas.updateOne(
      { _id: id },
      { $push: { steps: entry }, $set: { updatedAt: new Date() } },
      { writeConcern: { w: 'majority', j: true } }
    );
  }
  async activate(id: string) {
    const session = this.client.startSession();
    try {
      return await session.withTransaction(async () => {
        const saga = await this.sagas.findOne({ _id: id }, { session });
        if (!saga) throw new SagaConflict();
        if (
          !(
            saga.state === 'PG_REGISTERED' ||
            saga.state === 'ANALYTICS_RECORDED' ||
            (saga.state === 'PREPARED' && saga.oldHash === null)
          )
        ) {
          return saga;
        }
        const current = await this.qrs.findOne({ _id: saga.miembroId }, { session });
        if ((current?.hash ?? null) !== saga.oldHash || !saga.newHash) throw new SagaDefinitiveFailure();
        await this.qrs.updateOne({ _id: saga.miembroId }, { $set: {
          hash: saga.newHash, updatedAt: new Date(), updatedBy: saga.actor
        } }, { upsert: true, session });
        const state = saga.oldHash === null ? 'COMPLETED' : 'ACTIVATED';
        await this.sagas.updateOne({ _id: id }, { $set: { state, updatedAt: new Date() },
          ...(state === 'COMPLETED' ? { $unset: { activeMember: '' } } : {}) }, { session });
        return { ...saga, state } as QrSaga;
      }, { writeConcern: { w: 'majority', j: true } });
    } finally { await session.endSession(); }
  }
}
