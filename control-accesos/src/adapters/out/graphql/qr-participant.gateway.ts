import { SagaDefinitiveFailure, SagaPending, type QrParticipant, type ParticipantState } from '../../../application/qr-saga.js';
export class SpringQrParticipant implements QrParticipant {
  constructor(private readonly endpoint: string) {}
  private async request(id: string, token: string, method: string, member?: string, suffix = '') {
    const response = await fetch(this.endpoint + '/' + id + suffix, {
      method, signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(member ? { body: JSON.stringify({ miembroId: member }) } : {})
    });
    if (method === 'GET' && response.status === 404) return null;
    if (!response.ok) {
      if ([400, 404, 409, 422].includes(response.status)) throw new SagaDefinitiveFailure();
      throw new SagaPending();
    }
    const state = await response.json() as ParticipantState;
    if (state.sagaId !== id || !['PENDING', 'CONFIRMED', 'CANCELLED'].includes(state.estado) || !state.miembroId) throw new SagaPending();
    return { ...state, miembroId: String(state.miembroId) };
  }
  status(id: string, token: string) { return this.request(id, token, 'GET'); }
  async prepare(id: string, member: string, token: string) { return (await this.request(id, token, 'PUT', member))!; }
  async cancel(id: string, member: string, token: string) { return (await this.request(id, token, 'POST', member, '/cancel'))!; }
  async confirm(id: string, member: string, token: string) { return (await this.request(id, token, 'POST', member, '/confirm'))!; }
}
