// Prueba real HTTP. Solo imprime resultados; no muestra credenciales ni tokens.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const config = Object.fromEntries(fs.readFileSync(path.resolve(__dirname, '..', '.env.keycloak'), 'utf8')
  .split(/\r?\n/).filter(line => line && !line.startsWith('#')).map(line => {
    const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)];
  }));
const backend = 'http://localhost:8081/graphql';
const legacy = 'http://localhost:8080/graphql';
async function graphql(url, query, variables = {}, token) {
  const response = await fetch(url, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ query, variables })
  });
  const text = await response.text();
  let body; try { body = JSON.parse(text); } catch { body = {}; }
  return { status: response.status, body };
}
async function token(username, key) {
  const response = await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({ grant_type: 'password', client_id: 'biblioteca-backend', username, password: config[key] })
  });
  const body = await response.json();
  assert(response.ok && body.access_token, 'No se pudo obtener token de prueba');
  return body.access_token;
}
const mutation = 'mutation($id: ID!, $habilitado: Boolean!) { cambiarHabilitacionMiembro(id: $id, habilitado: $habilitado) { id habilitado } }';
(async () => {
  let memberId;
  let admin;
  const count = async () => {
    const r = await graphql(legacy, '{ miembros { id } }');
    assert(Array.isArray(r.body.data?.miembros), 'No se pudo consultar miembros');
    return r.body.data.miembros.length;
  };
  const countUsers = async () => {
    const r = await graphql(legacy, '{ totalUsuarios }');
    assert.equal(typeof r.body.data?.totalUsuarios, 'number', 'No se pudo consultar cuentas');
    return r.body.data.totalUsuarios;
  };
  const before = await count();
  const usersBefore = await countUsers();
  try {
    admin = await token('admin.prueba', 'KEYCLOAK_TEST_ADMIN_PASSWORD');
    const operator = await token('operador.prueba', 'KEYCLOAK_TEST_OPERATOR_PASSWORD');
    const claims = JSON.parse(Buffer.from(operator.split('.')[1], 'base64url').toString());
    assert(claims.realm_access.roles.includes('OPERADOR'), 'Falta rol OPERADOR');
    assert(!claims.realm_access.roles.includes('ADMINISTRADOR'), 'Operador con rol incorrecto');
    const password = crypto.randomBytes(24).toString('base64url');
    const email = 'keycloak-smoke-' + crypto.randomUUID() + '@example.invalid';
    const created = await graphql(backend, 'mutation($input: MiembroInput!) { crearMiembroSinAuth(input: $input) { id habilitado } }', {
      input: { nombre: 'Prueba', apellido: 'Keycloak', direccion: 'Fixture local', telefono: '0000000', email, password }
    }, admin);
    memberId = created.body.data?.crearMiembroSinAuth?.id;
    assert(memberId && !created.body.errors, 'No se pudo crear miembro de prueba');
    const login = await graphql(legacy, 'mutation($input: LoginRequest!) { login(loginRequest: $input) { token } }', { input: { email, password } });
    const previousToken = login.body.data?.login?.token;
    assert(previousToken, 'No se pudo obtener JWT del login anterior');
    // Confirma que el JWT anterior sigue siendo valido en el entorno Angular.
    const oldAllowed = await graphql(legacy, mutation, { id: memberId, habilitado: false }, previousToken);
    assert.equal(oldAllowed.body.data?.cambiarHabilitacionMiembro?.habilitado, false, 'JWT anterior no valido en legacy');
    const state = async () => {
      const r = await graphql(backend, 'query($id: ID!) { miembro(id: $id) { habilitado } }', { id: memberId }, admin);
      assert.equal(typeof r.body.data?.miembro?.habilitado, 'boolean', 'No se pudo leer estado');
      return r.body.data.miembro.habilitado;
    };
    const allowed = await graphql(backend, mutation, { id: memberId, habilitado: true }, admin);
    assert.equal(allowed.body.data?.cambiarHabilitacionMiembro?.habilitado, true, 'ADMINISTRADOR rechazado');
    assert.equal(await state(), true, 'Estado no persistido');
    console.log('ADMINISTRADOR: permitido; estado persistido.');
    for (const [label, credential] of [['OPERADOR', operator], ['Sin token', undefined], ['JWT anterior', previousToken]]) {
      const result = await graphql(backend, mutation, { id: memberId, habilitado: false }, credential);
      assert(result.status === 401 || result.status === 403 || result.body.errors?.length, label + ': no fue rechazado');
      assert.equal(await state(), true, label + ': modifico el estado');
      console.log(label + ': rechazado; estado sin cambios (HTTP ' + result.status + ').');
    }
    const disabled = await graphql(backend, mutation, { id: memberId, habilitado: false }, admin);
    assert.equal(disabled.body.data?.cambiarHabilitacionMiembro?.habilitado, false, 'No se pudo deshabilitar');
    assert.equal(await state(), false);
    console.log('ADMINISTRADOR: deshabilitacion confirmada. Legacy: JWT anterior operativo.');
  } finally {
    if (memberId) {
      const removed = await graphql(backend, 'mutation($id: ID!) { eliminarMiembro(id: $id) }', { id: memberId }, admin);
      assert.equal(removed.body.data?.eliminarMiembro, true, 'No se pudo limpiar el fixture');
      console.log('Miembro y cuenta de prueba eliminados.');
    }
    assert.equal(await count(), before, 'Cambio inesperado en el numero de miembros');
    assert.equal(await countUsers(), usersBefore, 'No se limpio la cuenta de prueba');
  }
})().catch(error => { console.error('Prueba Keycloak fallida: ' + error.message); process.exitCode = 1; });
