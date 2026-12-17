import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { OutboxRelay } from '../../application/outbox.js';
export class OutboxWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private current?: Promise<void>;
  constructor(private readonly relay: OutboxRelay) {}
  onModuleInit() {
    this.timer = setInterval(() => {
      if (this.current) return;
      this.current = this.relay.flush().catch(() => {
        console.warn('Outbox pendiente; se reintentara sin cambiar eventId.');
      }).finally(() => { this.current = undefined; });
    }, 1000);
  }
  async onModuleDestroy() { clearInterval(this.timer); await this.current; }
}
