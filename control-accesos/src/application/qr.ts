import { UnknownQr } from '../domain/visit.js';
import type { MemberQrRepository, MemberEligibility, QrTokens, OperatorContext } from './ports.js';
import { RegisterEntry, RegisterExit } from './access.js';
export class IssueMemberQr {
  constructor(private readonly repository: MemberQrRepository, private readonly tokens: QrTokens,
    private readonly members: MemberEligibility) {}
  async execute(miembroId: string, actor: OperatorContext) {
    // El adaptador comprueba existencia. Se puede emitir aunque este deshabilitado.
    await this.members.isEnabled(miembroId, actor.accessToken);
    const generated = this.tokens.generate();
    await this.repository.replace(miembroId, generated.hash, actor.reference);
    return { miembroId, qrCode: generated.code };
  }
}
export class RegisterQrEntry {
  constructor(private readonly repository: MemberQrRepository, private readonly tokens: QrTokens,
    private readonly entry: RegisterEntry) {}
  async execute(qrCode: string, operator: OperatorContext) {
    const miembroId = await this.repository.resolve(this.tokens.hash(qrCode));
    if (!miembroId) throw new UnknownQr();
    return this.entry.execute(miembroId, operator);
  }
}
export class RegisterQrExit {
  constructor(private readonly repository: MemberQrRepository, private readonly tokens: QrTokens,
    private readonly exit: RegisterExit) {}
  async execute(qrCode: string, operator: OperatorContext) {
    const miembroId = await this.repository.resolve(this.tokens.hash(qrCode));
    if (!miembroId) throw new UnknownQr();
    return this.exit.execute(miembroId, operator);
  }
}
