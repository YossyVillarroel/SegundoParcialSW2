const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { postgres, snapshot, digest, stats, tables } = require('./db.cjs');
const config = Object.fromEntries(fs.readFileSync(path.resolve(__dirname, '..', '.env.keycloak'), 'utf8')
  .split(/\r?\n/).filter(l => l && !l.startsWith('#')).map(l => {
    const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)];
  }));
const endpoint = 'http://localhost:8082/graphql';
async function graphql(query, variables = {}, token) {
  const r = await fetch(endpoint, { method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ query, variables }) });
  let body; try { body = await r.json(); } catch { body = {}; }
  return { status: r.status, body };
}
async function getToken(username, key) {
  const r = await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'biblioteca-backend',
      username, password: config[key] }) });
  const body = await r.json();
  assert(r.ok && body.access_token, 'No se pudo autenticar la cuenta de prueba');
  return body.access_token;
}
const mutation = 'mutation($id: ID!, $habilitado: Boolean!) { cambiarHabilitacionMiembro(id: $id, habilitado: $habilitado) { id habilitado } }';
(async () => {
  const source = snapshot('mysql');
  const copied = snapshot('postgres');
  assert.equal(digest(copied), digest(source), 'La copia no coincide con MySQL antes de probar');
  const entityDir = path.resolve(__dirname, '..', 'biblio_back/src/main/java/com/biblioteca');
  function entityTables(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) return entityTables(p);
      if (!entry.name.endsWith('.java')) return [];
      const text = fs.readFileSync(p, 'utf8');
      return /@Entity\b/.test(text) ? [text.match(/@Table\(name\s*=\s*"([^"]+)"/)[1]] : [];
    });
  }
  const entities = entityTables(entityDir).sort();
  const actual = postgres("SELECT tablename FROM pg_tables WHERE schemaname='public';").split('\n');
  assert(entities.every(name => actual.includes(name)), 'Falta una tabla de una entidad escaneada');
  assert.deepEqual(entities, Object.keys(tables).sort(), 'Actualizar el manifiesto de copia para las entidades actuales');
  console.log('Entidades cubiertas: ' + entities.join(', '));
  const migrations = postgres('SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank;').split('\n');
  assert.deepEqual(migrations, ['1', '2'], 'Historia Flyway inesperada');
  console.log('Flyway: V1 y V2 aplicadas; esquema validado por Hibernate en el arranque.');
  const admin = await getToken('admin.prueba', 'KEYCLOAK_TEST_ADMIN_PASSWORD');
  const operator = await getToken('operador.prueba', 'KEYCLOAK_TEST_OPERATOR_PASSWORD');
  const all = await graphql('{ totalUsuarios miembros { id habilitado } libros { id } prestamos { id } accesos { id } }', {}, admin);
  assert(!all.body.errors, 'Consulta GraphQL de modulos heredados fallida');
  assert.equal(all.body.data.totalUsuarios, copied.usuario.length);
  for (const [key, table] of [['miembros','miembro'],['libros','libro'],['prestamos','prestamo'],['accesos','acceso_biblioteca']])
    assert.equal(all.body.data[key].length, copied[table].length, 'Conteo GraphQL diferente');
  let memberId;
  try {
    const created = await graphql('mutation($input: MiembroInput!) { crearMiembroSinAuth(input: $input) { id habilitado } }', {
      input: { nombre: 'PruebaPostgres', apellido: 'Autorizacion', direccion: 'Fixture temporal', telefono: '0000000',
        email: 'postgres-' + crypto.randomUUID() + '@example.invalid', password: crypto.randomBytes(24).toString('base64url') }
    }, admin);
    memberId = created.body.data?.crearMiembroSinAuth?.id;
    assert(memberId && !created.body.errors, 'No se pudo crear el fixture PostgreSQL');
    assert(Number(memberId) > Math.max(0, ...copied.miembro.map(row => row.id)), 'Secuencia de miembro no actualizada');
    const inserted = snapshot('postgres').miembro.find(row => row.id === Number(memberId));
    assert(inserted.usuario_id > Math.max(0, ...copied.usuario.map(row => row.id)), 'Secuencia de usuario no actualizada');
    assert.equal(inserted.habilitado, false);
    const enabled = await graphql(mutation, { id: memberId, habilitado: true }, admin);
    assert.equal(enabled.body.data?.cambiarHabilitacionMiembro?.habilitado, true, 'ADMINISTRADOR rechazado');
    const current = snapshot('postgres');
    assert.equal(current.miembro.find(row => row.id === Number(memberId)).habilitado, true);
    console.log('ADMINISTRADOR: cambio permitido y persistido; nuevas identidades y vinculo correctos.');
    for (const [label, credential] of [['OPERADOR', operator], ['Sin token', undefined]]) {
      const denied = await graphql(mutation, { id: memberId, habilitado: false }, credential);
      assert(denied.status === 401 || denied.status === 403 || denied.body.errors?.length, label + ' no rechazado');
      assert.equal(digest(snapshot('postgres')), digest(current), label + ' modifico el destino');
      console.log(label + ': rechazado sin cambiar el estado ni otras filas.');
    }
    const disabled = await graphql(mutation, { id: memberId, habilitado: false }, admin);
    assert.equal(disabled.body.data?.cambiarHabilitacionMiembro?.habilitado, false);
  } finally {
    if (memberId) {
      const deleted = await graphql('mutation($id: ID!) { eliminarMiembro(id: $id) }', { id: memberId }, admin);
      assert.equal(deleted.body.data?.eliminarMiembro, true, 'No se pudo limpiar el fixture');
    }
    assert.equal(digest(snapshot('postgres')), digest(copied), 'Quedan cambios en los datos copiados');
    assert.equal(digest(snapshot('mysql')), digest(source), 'El origen MySQL cambio durante la prueba');
  }
  console.log(JSON.stringify({ resultado: stats(snapshot('postgres')), fixturesEliminados: true, origenMySQLSinCambios: true }));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
