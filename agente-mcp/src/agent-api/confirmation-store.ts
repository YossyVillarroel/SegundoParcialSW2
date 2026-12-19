import { randomUUID } from 'node:crypto';
import { config } from '../config.js';

export interface PendingConfirmation {
  confirmationToken: string;
  actorSub: string;
  actorUsername: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  summary: string;
  createdAt: number;
  expiresAt: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
}

export class ConfirmationStore {
  private readonly items = new Map<string, PendingConfirmation>();

  create(input: {
    actorSub: string;
    actorUsername: string;
    toolName: string;
    toolArgs: Record<string, unknown>;
    summary: string;
  }): PendingConfirmation {
    this.purgeExpired();
    const now = Date.now();
    const item: PendingConfirmation = {
      confirmationToken: randomUUID(),
      actorSub: input.actorSub,
      actorUsername: input.actorUsername,
      toolName: input.toolName,
      toolArgs: input.toolArgs,
      summary: input.summary,
      createdAt: now,
      expiresAt: now + config.confirmationTtlSeconds * 1000,
      status: 'PENDING'
    };
    this.items.set(item.confirmationToken, item);
    return item;
  }

  consume(
    confirmationToken: string,
    actorSub: string,
    approved: boolean
  ): { ok: true; item: PendingConfirmation } | { ok: false; statusCode: number; error: string } {
    this.purgeExpired();
    const item = this.items.get(confirmationToken);
    if (!item) {
      return {
        ok: false,
        statusCode: 404,
        error: 'Token de confirmación no encontrado o expirado.'
      };
    }

    if (item.actorSub !== actorSub) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Solo el administrador que originó la propuesta puede confirmarla o cancelarla.'
      };
    }

    if (item.status !== 'PENDING') {
      return {
        ok: false,
        statusCode: 409,
        error: `La propuesta ya fue procesada previamente (estado: ${item.status}).`
      };
    }

    if (Date.now() > item.expiresAt) {
      item.status = 'EXPIRED';
      return {
        ok: false,
        statusCode: 410,
        error: 'El token de confirmación expiró. Solicita nuevamente la acción al agente.'
      };
    }

    item.status = approved ? 'APPROVED' : 'REJECTED';
    return { ok: true, item };
  }

  private purgeExpired() {
    const now = Date.now();
    for (const [token, item] of this.items.entries()) {
      if (now > item.expiresAt + 60_000) {
        this.items.delete(token);
      }
    }
  }
}
