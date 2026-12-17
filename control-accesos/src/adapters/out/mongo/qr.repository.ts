import { MongoClient, MongoServerError, type Collection } from 'mongodb';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import type { MemberQrRepository } from '../../../application/ports.js';
import { StorageUnavailable } from '../../../domain/visit.js';
interface QrDocument { _id: string; hash: string; updatedAt: Date; updatedBy: string; }
export class MongoMemberQrRepository implements MemberQrRepository, OnModuleInit, OnModuleDestroy {
  private readonly collection: Collection<QrDocument>;
  constructor(private readonly client: MongoClient, database: string) {
    this.collection = client.db(database).collection<QrDocument>('miembro_qr');
  }
  async onModuleInit() {
    try {
      await this.client.connect();
      await this.collection.createIndex({ hash: 1 }, { name: 'qr_hash_unico', unique: true });
    } catch { throw new Error('No se pudo inicializar el repositorio QR.'); }
  }
  async onModuleDestroy() { await this.client.close(); }
  async replace(miembroId: string, hash: string, actor: string) {
    const update = { $set: { hash, updatedAt: new Date(), updatedBy: actor } };
    try {
      // _id unico por miembro: reemplaza el hash, no conserva credenciales previas.
      await this.collection.updateOne({ _id: miembroId }, update, { upsert: true });
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000 && error.keyPattern?._id) {
        try {
          const result = await this.collection.updateOne({ _id: miembroId }, update);
          if (result.matchedCount === 1) return;
        } catch { /* No exponer el hash ni la respuesta MongoDB. */ }
      }
      throw new StorageUnavailable();
    }
  }
  async resolve(hash: string): Promise<string | null> {
    try { return (await this.collection.findOne({ hash }, { projection: { _id: 1 } }))?._id ?? null; }
    catch { throw new StorageUnavailable(); }
  }
}
