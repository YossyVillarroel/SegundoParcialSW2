import { MongoClient, MongoServerError, ObjectId, type Collection, type WithId } from 'mongodb';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { ClientSession } from 'mongodb';
import { MemberDisabled, UnknownQr, OperationConflict } from '../../../domain/visit.js';
import type { AccessEvent, OutboxStore } from '../../../application/outbox.js';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import type { VisitRepository } from '../../../application/ports.js';
import { AlreadyOpen, NoOpenVisit, StorageUnavailable, type Visit } from '../../../domain/visit.js';
interface VisitDocument {
  outbox?: Array<AccessEvent & { sentAt: Date | null }>;
  miembroId: string; entrada: Date; salida: Date | null; abierta: boolean;
  operadorIngreso: string; operadorEgreso: string | null;
}
export class MongoVisitRepository implements VisitRepository, OutboxStore, OnModuleInit, OnModuleDestroy {
  private readonly session = new AsyncLocalStorage<ClientSession>();
  private readonly receipts: Collection<{ _id: string; fingerprint: string; result?: Visit; error?: string }>;
  private readonly collection: Collection<VisitDocument>;
  constructor(private readonly client: MongoClient, database: string) {
    this.collection = client.db(database).collection<VisitDocument>('visitas');
    this.receipts = client.db(database).collection('operaciones');
  }
  async onModuleInit() {
    try {
      await this.client.connect();
      // Se espera al indice antes de abrir HTTP. No se borran ni sincronizan otros indices.
      await this.collection.createIndex({ miembroId: 1 }, {
        name: 'una_visita_abierta_por_miembro', unique: true, partialFilterExpression: { abierta: true }
      });
      await this.collection.createIndex({ 'outbox.sentAt': 1 }, { name: 'outbox_pendientes' });
      await this.receipts.createIndex({ fingerprint: 1 }, { name: 'huella_operacion' });
    } catch { throw new Error('No se pudo conectar MongoDB o verificar el indice de visitas abiertas.'); }
  }
  async onModuleDestroy() { await this.client.close(); }
  async ping() { await this.client.db().command({ ping: 1 }); }
  private map(document: WithId<VisitDocument>): Visit {
    return { id: document._id.toHexString(), miembroId: document.miembroId,
      entrada: document.entrada, salida: document.salida, abierta: document.abierta,
      operadorIngreso: document.operadorIngreso, operadorEgreso: document.operadorEgreso };
  }
  async open(miembroId: string, operador: string): Promise<Visit> {
    const session = this.session.getStore();
    if (session && await this.collection.findOne({ miembroId, abierta: true }, { session })) throw new AlreadyOpen();
    const id = new ObjectId();
    const fecha = new Date();
    const document: VisitDocument = { miembroId, entrada: fecha, salida: null,
      abierta: true, operadorIngreso: operador, operadorEgreso: null,
      outbox: [{ eventId: randomUUID(), tipo: 'IngresoConfirmado', visitaId: id.toHexString(),
        fecha: fecha.toISOString(), sentAt: null }] };
    try {
      const result = await this.collection.insertOne({ ...document, _id: id }, session ? { session } : { writeConcern: { w: 1, j: true } });
      return this.map({ ...document, _id: result.insertedId });
    } catch (error) {
      if (session) throw error;
      if (error instanceof MongoServerError && error.code === 11000) throw new AlreadyOpen();
      throw new StorageUnavailable();
    }
  }
  async close(miembroId: string, operador: string): Promise<Visit> {
    const session = this.session.getStore();
    try {
      const fecha = new Date();
      // Pipeline: el ID de visita y el evento se generan en el mismo update atomico.
      const document = await this.collection.findOneAndUpdate({ miembroId, abierta: true }, [{
        $set: { abierta: false, salida: fecha, operadorEgreso: { $literal: operador },
          outbox: { $concatArrays: [{ $ifNull: ['$outbox', []] }, [{
            eventId: randomUUID(), tipo: 'EgresoConfirmado', visitaId: { $toString: '$_id' },
            fecha: fecha.toISOString(), sentAt: null
          }]] } }
      }], { returnDocument: 'after', ...(session ? { session } : { writeConcern: { w: 1, j: true } }) });
      if (!document) throw new NoOpenVisit();
      return this.map(document);
    } catch (error) {
      if (session) throw error;
      if (error instanceof NoOpenVisit) throw error;
      throw new StorageUnavailable();
    }
  }
  async operation(id: string, fingerprint: string, task: () => Promise<Visit>): Promise<Visit> {
    const errors = { MemberDisabled, UnknownQr, AlreadyOpen, NoOpenVisit };
    for (let attempt = 0; attempt < 5; attempt++) {
      const session = this.client.startSession();
      try {
        const receipt = await session.withTransaction(async () => {
          const saved = await this.receipts.findOne({ _id: id }, { session });
          if (saved) {
            if (saved.fingerprint !== fingerprint) throw new OperationConflict();
            return saved;
          }
          let result: Visit | undefined, error: string | undefined;
          try { result = await this.session.run(session, task); }
          catch (e) {
            const code = Object.entries(errors).find(([, Type]) => e instanceof Type)?.[0];
            if (!code) throw e;
            error = code;
          }
          const record: { _id: string; fingerprint: string; result?: Visit; error?: string } = { _id: id, fingerprint, ...(result ? { result } : { error }) };
          await this.receipts.insertOne(record, { session });
          return record;
        }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority', j: true } });
        if (receipt.error) throw new errors[receipt.error as keyof typeof errors]();
        return receipt.result!;
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000 && attempt < 4) continue;
        if (error instanceof OperationConflict || Object.values(errors).some(Type => error instanceof Type)) throw error;
        // Errores transitorios no se convierten en rechazo persistido.
        throw new StorageUnavailable();
      } finally { await session.endSession(); }
    }
    throw new StorageUnavailable();
  }
  async pendingEvents(): Promise<AccessEvent[]> {
    const documents = await this.collection.find({ outbox: { $elemMatch: { sentAt: null } } },
      { projection: { outbox: 1 } }).sort({ entrada: 1, _id: 1 }).limit(100).toArray();
    return documents.flatMap(d => (d.outbox ?? []).filter(e => e.sentAt === null)
      .map(({ eventId, tipo, visitaId, fecha }) => ({ eventId, tipo, visitaId, fecha })));
  }
  async markSent(eventId: string): Promise<void> {
    await this.collection.updateOne({ 'outbox.eventId': eventId },
      { $set: { 'outbox.$[event].sentAt': new Date() } },
      { arrayFilters: [{ 'event.eventId': eventId, 'event.sentAt': null }], writeConcern: { w: 1, j: true } });
  }
}
