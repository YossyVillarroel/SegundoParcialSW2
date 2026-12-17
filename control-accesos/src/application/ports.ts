import type { Visit } from '../domain/visit.js';
export interface VisitRepository {
  open(miembroId: string, operador: string): Promise<Visit>;
  close(miembroId: string, operador: string): Promise<Visit>;
}
export interface MemberEligibility {
  isEnabled(miembroId: string, accessToken: string): Promise<boolean>;
}
export interface OperatorContext { reference: string; accessToken: string; }

export interface MemberQrRepository {
  replace(miembroId: string, hash: string, actor: string): Promise<void>;
  resolve(hash: string): Promise<string | null>;
}
export interface QrTokens {
  generate(): { code: string; hash: string };
  hash(code: string): string;
}
