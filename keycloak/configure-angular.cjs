// Actualiza solo el cliente Angular del realm existente. No reimporta ni borra usuarios.
const fs = require('node:fs');
const path = require('node:path');
const config = Object.fromEntries(fs.readFileSync(path.resolve(__dirname, '..', '.env.keycloak'), 'utf8')
  .split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => {
    const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)];
  }));
async function connectAdmin() {
  const tokenResponse = await fetch('http://localhost:8180/realms/master/protocol/openid-connect/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli',
      username: config.KEYCLOAK_BOOTSTRAP_ADMIN, password: config.KEYCLOAK_BOOTSTRAP_PASSWORD })
  });
  const token = (await tokenResponse.json()).access_token;
  if (!tokenResponse.ok || !token) throw new Error('No se pudo autenticar la administracion local');
  async function api(endpoint, method = 'GET', body) {
    const r = await fetch('http://localhost:8180/admin/realms/biblioteca' + endpoint, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (!r.ok) { const error = new Error('Admin API HTTP ' + r.status); error.status = r.status; throw error; }
    return method === 'GET' ? r.json() : { location: r.headers.get('location') };
  }
  return api;
}

async function configureAngular() {
  const api = await connectAdmin();
  const realm = JSON.parse(fs.readFileSync(path.join(__dirname, 'biblioteca-realm.json'), 'utf8'));
  const client = realm.clients.find(c => c.clientId === 'biblioteca-angular');
  const existing = await api('/clients?clientId=biblioteca-angular');
  if (existing.length) await api('/clients/' + existing[0].id, 'PUT', client);
  else await api('/clients', 'POST', client);
  const [created] = await api('/clients?clientId=biblioteca-angular');
  const roles = await Promise.all(['ADMINISTRADOR', 'OPERADOR'].map(role => api('/roles/' + role)));
  await api('/clients/' + created.id + '/scope-mappings/realm', 'POST', roles);
  const saved = await api('/clients/' + created.id);
  if (!saved.publicClient || saved.directAccessGrantsEnabled || !saved.standardFlowEnabled ||
      saved.attributes['pkce.code.challenge.method'] !== 'S256') throw new Error('Configuracion OIDC incorrecta');
  console.log('Cliente publico biblioteca-angular actualizado: Authorization Code, PKCE S256 y URLs locales.');
}

module.exports = { connectAdmin };
if (require.main === module) configureAngular().catch(error => { console.error(error.message); process.exitCode = 1; });
