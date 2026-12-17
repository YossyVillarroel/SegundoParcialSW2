import { Injectable, UnauthorizedException, ForbiddenException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request } from 'express';
import type { OperatorContext } from '../../../application/ports.js';
import { required } from '../../../config.js';
import { operatorReference } from './operator-reference.js';
export type OperatorRequest = Request & { operator: OperatorContext };
class KeycloakRoleGuard implements CanActivate {
  constructor(private readonly role: string) {}
  private readonly keys = createRemoteJWKSet(new URL(required('KEYCLOAK_JWK_SET_URI')), { timeoutDuration: 3000 });
  private readonly issuer = required('KEYCLOAK_ISSUER_URI');
  private readonly audience = required('KEYCLOAK_AUDIENCE');
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OperatorRequest>();
    const match = /^Bearer ([^\s]+)$/i.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Se requiere una sesion valida.');
    let reference: string;
    let roles: unknown;
    try {
      const { payload } = await jwtVerify(match[1], this.keys, { issuer: this.issuer, audience: this.audience,
        algorithms: ['RS256'], requiredClaims: ['exp', 'iat'] });
      const actor = operatorReference(payload);
      if (!actor) throw new Error();
      reference = actor;
      roles = (payload.realm_access as { roles?: unknown } | undefined)?.roles;
    } catch { throw new UnauthorizedException('Sesion no valida o expirada.'); }
    if (!Array.isArray(roles) || !roles.includes(this.role)) throw new ForbiddenException('Se requiere el rol ' + this.role + '.');
    request.operator = { reference, accessToken: match[1] };
    return true;
  }
}

@Injectable()
export class KeycloakOperatorGuard extends KeycloakRoleGuard {
  constructor() { super('OPERADOR'); }
}
@Injectable()
export class KeycloakAdministratorGuard extends KeycloakRoleGuard {
  constructor() { super('ADMINISTRADOR'); }
}
