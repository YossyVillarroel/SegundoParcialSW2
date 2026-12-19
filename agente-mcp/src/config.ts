import 'dotenv/config';

function env(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : fallback;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  port: envInt('PORT', 3005),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
  geminiModel: env('GEMINI_MODEL', 'gemini-2.5-flash'),
  ms1GraphqlUrl: env('MS1_GRAPHQL_URL', 'http://localhost:8082/graphql'),
  ms2AccessUrl: env('MS2_ACCESS_URL', 'http://localhost:3001').replace(/\/+$/, ''),
  ms3AnalyticsUrl: env('MS3_ANALYTICS_URL', 'http://localhost:8003').replace(/\/+$/, ''),
  keycloakIssuerUri: env('KEYCLOAK_ISSUER_URI', 'http://localhost:8180/realms/biblioteca'),
  keycloakJwkSetUri: env(
    'KEYCLOAK_JWK_SET_URI',
    'http://localhost:8180/realms/biblioteca/protocol/openid-connect/certs'
  ),
  keycloakAudience: env('KEYCLOAK_AUDIENCE', 'biblioteca-backend'),
  corsOrigins: env(
    'CORS_ORIGINS',
    'http://localhost:4200,http://localhost:9000,http://127.0.0.1:4200,http://127.0.0.1:9000'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  confirmationTtlSeconds: envInt('CONFIRMATION_TTL_SECONDS', 300),
  occupancyCapacity: envInt('LIBRARY_CAPACITY', 50),
  n8nWebhookPlaceholder: env('N8N_ALERT_WEBHOOK_URL', 'http://n8n:5678/webhook/alerta-ocupacion')
};
