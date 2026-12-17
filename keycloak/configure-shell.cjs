const fs = require('node:fs');
const path = require('node:path');
const { connectAdmin } = require('./configure-angular.cjs');
(async () => {
  const api = await connectAdmin();
  if ((await api('')).registrationAllowed !== false) throw new Error('El registro publico debe permanecer desactivado');
  const realm = JSON.parse(fs.readFileSync(path.join(__dirname, 'biblioteca-realm.json'), 'utf8'));
  const client = realm.clients.find(c => c.clientId === 'biblioteca-shell');
  const existing = await api('/clients?clientId=' + client.clientId);
  if (existing.length) await api('/clients/' + existing[0].id, 'PUT', client);
  else await api('/clients', 'POST', client);
  const [created] = await api('/clients?clientId=' + client.clientId);
  const scopes = await api('/client-scopes');
  for (const name of client.defaultClientScopes) {
    const scope = scopes.find(s => s.name === name);
    if (!scope) throw new Error('Falta scope OIDC');
    await api('/clients/' + created.id + '/default-client-scopes/' + scope.id, 'PUT');
  }
  const roles = await Promise.all(['ADMINISTRADOR','OPERADOR'].map(name => api('/roles/' + name)));
  await api('/clients/' + created.id + '/scope-mappings/realm', 'POST', roles);
  const saved = await api('/clients/' + created.id);
  const assigned = await api('/clients/' + created.id + '/scope-mappings/realm');
  const defaults = await api('/clients/' + created.id + '/default-client-scopes');
  if (!assigned.some(r => r.name === 'OPERADOR') ||
      !client.defaultClientScopes.every(name => defaults.some(s => s.name === name)) ||
      JSON.stringify([...saved.redirectUris].sort()) !== JSON.stringify([...client.redirectUris].sort()) ||
      saved.attributes['post.logout.redirect.uris'] !== client.attributes['post.logout.redirect.uris'] ||
      (await api('')).registrationAllowed !== false) throw new Error('Configuracion single-spa incompleta');
  if (!saved.publicClient || !saved.standardFlowEnabled || saved.directAccessGrantsEnabled ||
      saved.attributes['pkce.code.challenge.method'] !== 'S256') throw new Error('Cliente OIDC no valido');
  console.log('Cliente publico single-spa configurado con PKCE S256 y retornos en localhost:9000; cuentas y roles conservados.');
})().catch(() => { console.error('No se pudo configurar el cliente single-spa; no se muestran respuestas sensibles.'); process.exitCode = 1; });
