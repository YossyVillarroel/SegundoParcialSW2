import {
  SagaDefinitiveFailure,
  SagaPending,
  type AnalyticsSagaParticipant,
  type AnalyticsParticipantState
} from '../../../application/qr-saga.js';

export class LaravelAnalyticsSagaParticipant implements AnalyticsSagaParticipant {
  private readonly baseUrl: string;

  constructor(endpoint: string) {
    this.baseUrl = endpoint.replace(/\/+$/, '');
  }

  private async request(
    path: string,
    method: 'GET' | 'POST',
    token: string,
    body?: Record<string, unknown>
  ): Promise<AnalyticsParticipantState | null> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });

    if (method === 'GET' && response.status === 404) return null;
    if (!response.ok) {
      if ([400, 404, 409, 422].includes(response.status)) {
        throw new SagaDefinitiveFailure(`MS3 rechazó la operación SAGA (HTTP ${response.status}).`);
      }
      throw new SagaPending(`MS3 no disponible temporalmente (HTTP ${response.status}).`);
    }

    const data = (await response.json()) as AnalyticsParticipantState;
    if (!data?.sagaId || !['RECORDED', 'COMPENSATED'].includes(data.estado)) {
      throw new SagaPending('Respuesta inesperada de MS3 para la SAGA.');
    }
    return data;
  }

  status(id: string, token: string): Promise<AnalyticsParticipantState | null> {
    return this.request(`/saga/qr-reemplazo/${encodeURIComponent(id)}`, 'GET', token);
  }

  async register(id: string, member: string, token: string): Promise<AnalyticsParticipantState> {
    const result = await this.request('/saga/qr-reemplazo', 'POST', token, {
      sagaId: id,
      miembroId: member
    });
    if (!result) throw new SagaPending('MS3 no devolvió estado al registrar la SAGA.');
    return result;
  }

  async compensate(id: string, member: string, token: string): Promise<AnalyticsParticipantState> {
    const result = await this.request(
      `/saga/qr-reemplazo/${encodeURIComponent(id)}/compensar`,
      'POST',
      token,
      { miembroId: member }
    );
    if (!result) throw new SagaPending('MS3 no devolvió estado al compensar la SAGA.');
    return result;
  }
}
