import amqp, { type ChannelModel, type ConfirmChannel } from 'amqplib';
import type { OnModuleDestroy } from '@nestjs/common';
import type { AccessEvent, EventPublisher } from '../../application/outbox.js';

export class RabbitPublisher implements EventPublisher, OnModuleDestroy {
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;
  constructor(private readonly url: string) {}
  private async connect(): Promise<ConfirmChannel> {
    if (this.channel) return this.channel;
    const connection = await amqp.connect(this.url, { timeout: 5000 });
    this.connection = connection;
    connection.on('error', () => {}); // No imprimir URI ni credenciales del driver.
    connection.on('close', () => { if (this.connection === connection) this.channel = undefined; });
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => {});
    channel.on('close', () => { if (this.channel === channel) this.channel = undefined; });
    await channel.assertExchange('accesos.eventos', 'topic', { durable: true });
    await channel.assertQueue('accesos.eventos.pendientes', { durable: true });
    await channel.bindQueue('accesos.eventos.pendientes', 'accesos.eventos', 'accesos.*');
    this.channel = channel;
    return channel;
  }
  async publish(event: AccessEvent): Promise<void> {
    try {
      const channel = await this.connect();
      await new Promise<void>((resolve, reject) => {
        const finish = (error?: Error | null) => {
          clearTimeout(timer);
          channel.off('return', returned);
          error ? reject(error) : resolve();
        };
        const returned = () => finish(new Error('Evento sin ruta en RabbitMQ'));
        const timer = setTimeout(() => finish(new Error('Confirmacion RabbitMQ agotada')), 5000);
        channel.once('return', returned);
        channel.publish('accesos.eventos', event.tipo === 'IngresoConfirmado' ? 'accesos.ingreso' : 'accesos.egreso',
          Buffer.from(JSON.stringify(event)), { persistent: true, mandatory: true,
            contentType: 'application/json', messageId: event.eventId, type: event.tipo }, finish);
      });
    } catch {
      await this.onModuleDestroy();
      throw new Error('RabbitMQ no confirmo el evento; permanece pendiente.');
    }
  }
  async onModuleDestroy() {
    const connection = this.connection;
    this.connection = undefined; this.channel = undefined;
    if (connection) await connection.close().catch(() => {});
  }
}
