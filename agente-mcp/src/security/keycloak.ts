import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { config } from '../config.js';

export interface AuthenticatedActor {
  subject: string;
  username: string;
  roles: string[];
  accessToken: string;
}

export class AuthError extends Error {
  constructor(
    public readonly statusCode: 401 | 403,
    message: string
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(config.keycloakJwkSetUri), {
      timeoutDuration: 4000
    });
  }
  return jwks;
}

export function extractBearerToken(authorizationHeader?: string): string {
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorizationHeader ?? '');
  if (!match) {
    throw new AuthError(401, 'Se requiere un token Bearer válido de Keycloak.');
  }
  return match[1];
}

export async function verifyKeycloakToken(
  token: string,
  requiredRole?: string
): Promise<AuthenticatedActor> {
  if (!token || !token.trim()) {
    throw new AuthError(401, 'Se requiere un token Bearer válido de Keycloak.');
  }

  let payload: JWTPayload;
  try {
    const verified = await jwtVerify(token, getJwks(), {
      issuer: config.keycloakIssuerUri,
      audience: config.keycloakAudience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat']
    });
    payload = verified.payload;
  } catch {
    throw new AuthError(401, 'Token de Keycloak inválido o expirado.');
  }

  const realmAccess = payload.realm_access as { roles?: unknown } | undefined;
  const roles = Array.isArray(realmAccess?.roles)
    ? realmAccess.roles.filter((r): r is string => typeof r === 'string')
    : [];

  if (requiredRole && !roles.includes(requiredRole)) {
    throw new AuthError(
      403,
      `Acceso denegado: se requiere el rol ${requiredRole} para esta operación.`
    );
  }

  const subject = typeof payload.sub === 'string' && payload.sub.trim() ? payload.sub : '';
  if (!subject) {
    throw new AuthError(401, 'El token no contiene un identificador de sujeto (sub) válido.');
  }

  const username =
    typeof payload.preferred_username === 'string' && payload.preferred_username.trim()
      ? payload.preferred_username
      : subject;

  return {
    subject,
    username,
    roles,
    accessToken: token
  };
}
