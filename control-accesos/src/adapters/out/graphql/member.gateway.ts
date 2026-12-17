import type { MemberEligibility } from '../../../application/ports.js';
import { EligibilityUnavailable } from '../../../domain/visit.js';
export class SpringMemberGateway implements MemberEligibility {
  constructor(private readonly endpoint: string, private readonly request: typeof fetch = fetch) {}
  async isEnabled(miembroId: string, accessToken: string): Promise<boolean> {
    try {
      const response = await this.request(this.endpoint, {
        method: 'POST', signal: AbortSignal.timeout(3000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
        body: JSON.stringify({ query: 'query($id: ID!) { miembro(id: $id) { id habilitado } }', variables: { id: miembroId } })
      });
      if (!response.ok) throw new EligibilityUnavailable();
      const body = await response.json() as { errors?: unknown[]; data?: { miembro?: { id?: string; habilitado?: boolean } } };
      const member = body.data?.miembro;
      if ((body.errors !== undefined && (!Array.isArray(body.errors) || body.errors.length > 0)) || !member || String(member.id) !== miembroId || typeof member.habilitado !== 'boolean')
        throw new EligibilityUnavailable();
      return member.habilitado;
    } catch { throw new EligibilityUnavailable(); }
  }
}
