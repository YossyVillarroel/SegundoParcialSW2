const fs = require('node:fs');
const path = require('node:path');
const { connectAdmin } = require('./configure-angular.cjs');
(async () => {
  const api = await connectAdmin();
  if ((await api('')).registrationAllowed !== false) throw new Error('El registro publico debe permanecer desactivado');
  const realm = JSON.parse(fs.readFileSync(path.join(__dirname, 'biblioteca-realm.json'), 'utf8'));
  const client = realm.clients.find(c => c.clientId === 'biblioteca-control-accesos');
  const existing = await api('/clients?clientId=' + client.clientId);
  if (existing.length) await api('/clients/' + existing[0].id, 'PUT', client);
  else await api('/clients', 'POST', client);
  const [created] = await api('/clients?clientId=' + client.clientId);
  const roles = await Promise.all(['ADMINISTRADOR', 'OPERADOR'].map(name => api('/roles/' + name)));
  await api('/clients/' + created.id + '/scope-mappings/realm', 'POST', roles);
  const saved = await api('/clients/' + created.id);
  if (!saved.publicClient || !saved.standardFlowEnabled || saved.directAccessGrantsEnabled ||
      saved.attributes['pkce.code.challenge.method'] !== 'S256') throw new Error('Cliente OIDC no valido');
  console.log('Cliente publico React configurado con PKCE S256 y retornos en localhost:4300; cuentas y roles conservados.');
})().catch(() => { console.error('No se pudo configurar el cliente React; no se muestran respuestas sensibles.'); process.exitCode = 1; });
