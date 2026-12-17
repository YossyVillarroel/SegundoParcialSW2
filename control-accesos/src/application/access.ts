import { MemberDisabled } from '../domain/visit.js';
import type { VisitRepository, MemberEligibility, OperatorContext } from './ports.js';
export class RegisterEntry {
  constructor(private readonly visits: VisitRepository, private readonly members: MemberEligibility) {}
  async execute(miembroId: string, operator: OperatorContext) {
    if (!await this.members.isEnabled(miembroId, operator.accessToken)) throw new MemberDisabled();
    return this.visits.open(miembroId, operator.reference);
  }
}
export class RegisterExit {
  constructor(private readonly visits: VisitRepository) {}
  execute(miembroId: string, operator: OperatorContext) {
    // No depende de GraphQL: permite salir aunque cambie la habilitacion.
    return this.visits.close(miembroId, operator.reference);
  }
}
