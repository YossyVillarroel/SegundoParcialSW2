#!/usr/bin/env node
/**
 * Prueba rápida extremo a extremo de agente-mcp:
 *  1) Verifica /api/agente/health y /api/agente/herramientas (protocolo MCP real).
 *  2) Si se provee ADMIN_JWT (o KEYCLOAK_TEST_ADMIN_PASSWORD), prueba:
 *     - Consulta de ocupación/patrones con respuesta y sugerencia proactiva.
 *     - Flujo de acción sensible con confirmación en 2 pasos (proponer_alerta_ocupacion).
 */

const AGENT_URL = (process.env.AGENT_URL || 'http://localhost:3005').replace(/\/+$/, '');
const KEYCLOAK_URL = (process.env.KEYCLOAK_URL || 'http://localhost:8180').replace(/\/+$/, '');
const ADMIN_USER = process.env.KEYCLOAK_ADMIN_USER || 'admin.prueba';
const ADMIN_PASS = process.env.KEYCLOAK_TEST_ADMIN_PASSWORD || '';

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, ok: res.ok, data };
}

async function resolveAdminToken() {
  if (process.env.ADMIN_JWT) return process.env.ADMIN_JWT.trim();
  if (!ADMIN_PASS) return null;

  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: 'biblioteca-backend',
    username: ADMIN_USER,
    password: ADMIN_PASS
  });

  const res = await fetchJson(
    `${KEYCLOAK_URL}/realms/biblioteca/protocol/openid-connect/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body
    }
  );
  if (!res.ok || !res.data?.access_token) {
    throw new Error(`No se pudo obtener token de Keycloak (HTTP ${res.status}): ${JSON.stringify(res.data)}`);
  }
  return res.data.access_token;
}

async function main() {
  console.log(`\n[1/4] GET ${AGENT_URL}/api/agente/health`);
  const health = await fetchJson(`${AGENT_URL}/api/agente/health`);
  console.log(`Status: ${health.status}`, health.data);
  if (!health.ok) process.exit(1);

  console.log(`\n[2/4] GET ${AGENT_URL}/api/agente/herramientas`);
  const tools = await fetchJson(`${AGENT_URL}/api/agente/herramientas`);
  console.log(`Status: ${tools.status} | Herramientas MCP: ${tools.data?.count}`);
  for (const t of tools.data?.tools || []) {
    console.log(`  - ${t.name}${t.requiresConfirmation ? ' [2-pasos]' : ''}`);
  }
  if (!tools.ok || (tools.data?.count ?? 0) < 6) process.exit(1);

  const token = await resolveAdminToken();
  if (!token) {
    console.log(
      '\n[INFO] Define ADMIN_JWT o KEYCLOAK_TEST_ADMIN_PASSWORD para ejecutar también las pruebas autenticadas [3/4] y [4/4].'
    );
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  };

  console.log(`\n[3/4] POST ${AGENT_URL}/api/agente/chat (ocupación + patrones + sugerencia)`);
  const chat1 = await fetchJson(`${AGENT_URL}/api/agente/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: '¿Cuál es la ocupación actual y qué patrones de asistencia observas? Sugiéreme mejoras.'
    })
  });
  console.log(`Status: ${chat1.status} | toolsUsed:`, chat1.data?.toolsUsed);
  console.log('Respuesta:\n', chat1.data?.reply);

  console.log(`\n[4/4] POST ${AGENT_URL}/api/agente/chat (acción sensible con confirmación en 2 pasos)`);
  const chat2 = await fetchJson(`${AGENT_URL}/api/agente/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      sessionId: chat1.data?.sessionId,
      message:
        'Propón una alerta de ocupación al 80% por canal email para admin@biblioteca.local cada 10 minutos.'
    })
  });
  console.log(`Status: ${chat2.status} | requiresConfirmation:`, chat2.data?.requiresConfirmation);
  console.log('Propuesta:', chat2.data?.proposedAction);

  if (chat2.data?.requiresConfirmation && chat2.data?.confirmationToken) {
    console.log(`\n[4b/4] POST ${AGENT_URL}/api/agente/confirmar (approved: true)`);
    const confirm = await fetchJson(`${AGENT_URL}/api/agente/confirmar`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        confirmationToken: chat2.data.confirmationToken,
        approved: true
      })
    });
    console.log(`Status: ${confirm.status}`, confirm.data);
  }
}

main().catch((err) => {
  console.error('Error en prueba:', err);
  process.exit(1);
});
