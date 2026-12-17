export interface AccessEvent {
  eventId: string;
  tipo: 'IngresoConfirmado' | 'EgresoConfirmado';
  visitaId: string;
  fecha: string;
}
export interface OutboxStore {
  pendingEvents(): Promise<AccessEvent[]>;
  markSent(eventId: string): Promise<void>;
}
export interface EventPublisher {
  publish(event: AccessEvent): Promise<void>;
}
// Entrega al menos una vez: un fallo entre confirmacion y markSent conserva el ID.
export class OutboxRelay {
  private running = false;
  constructor(private readonly store: OutboxStore, private readonly publisher: EventPublisher) {}
  async flush(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const event of await this.store.pendingEvents()) {
        await this.publisher.publish(event);
        await this.store.markSent(event.eventId);
      }
    } finally { this.running = false; }
  }
}
