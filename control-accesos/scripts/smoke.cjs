// Prueba HTTP real. No imprime tokens, contrasenas ni documentos de usuarios.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
function readEnv(file) {
  return Object.fromEntries(fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/)
    .filter(line => line && !line.startsWith('#')).map(line => {
      const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)];
    }));
}
const credentials = readEnv('.env.keycloak');
const local = readEnv('.env.control-accesos');
const graphqlUrl = 'http://localhost:8082/graphql';
async function token(username, key) {
  const response = await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({ grant_type: 'password', client_id: 'biblioteca-backend', username, password: credentials[key] })
  });
  const body = await response.json();
  assert(response.ok && body.access_token, 'No se pudo autenticar la cuenta de prueba');
  return body.access_token;
}
async function graphql(query, variables = {}, accessToken) {
  const response = await fetch(graphqlUrl, { method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}) },
    body: JSON.stringify({ query, variables }) });
  const body = await response.json();
  assert(response.ok && body.data && !body.errors?.length, 'Consulta GraphQL de prueba fallida');
  return body.data;
}
async function rest(path, qrCode, accessToken, port = 3001) {
  const response = await fetch('http://localhost:' + port + '/accesos/' + path, {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}) },
    body: JSON.stringify({ qrCode })
  });
  return { status: response.status, body: await response.json() };
}
async function issueQr(memberId, accessToken, port = 3001) {
  const response = await fetch('http://localhost:' + port + '/miembros/' + memberId + '/qr', {
    method: 'POST', headers: accessToken ? { Authorization: 'Bearer ' + accessToken } : {}
  });
  return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
}
function mongo(memberId, cleanup = false) {
  if (cleanup && !/^[1-9][0-9]*$/.test(memberId)) throw new Error('Limpieza sin ID de fixture valida cancelada');
  const script = '(async () => { const client = new Mongo("mongodb://127.0.0.1:27017"); ' +
    'await client.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD); ' +
    'const col = client.getDB(' + JSON.stringify(local.ACCESS_MONGO_DATABASE) + ').getCollection("visitas"); ' +
    'const qr = client.getDB(' + JSON.stringify(local.ACCESS_MONGO_DATABASE) + ').getCollection("miembro_qr"); ' +
    (cleanup ? 'await col.deleteMany({miembroId: ' + JSON.stringify(memberId) + '}); await qr.deleteOne({_id: ' + JSON.stringify(memberId) + '}); ' : '') +
    'const index = (await col.getIndexes()).find(i => i.name === "una_visita_abierta_por_miembro"); ' +
    'const qrIndex = (await qr.getIndexes()).find(i => i.name === "qr_hash_unico"); ' +
    'print(JSON.stringify({total: await col.countDocuments({}), own: await col.countDocuments({miembroId: ' + JSON.stringify(memberId) + '}), ' +
    'open: await col.countDocuments({miembroId: ' + JSON.stringify(memberId) + ', abierta: true}), ' +
    'indexUnique: index?.unique, partial: index?.partialFilterExpression, qrTotal: await qr.countDocuments({}), ' +
    'qrIndexUnique: qrIndex?.unique, ownQr: await qr.findOne({_id: ' + JSON.stringify(memberId) + '})})); })();';
  const result = cp.spawnSync('docker', ['exec', 'control-accesos-mongo', 'mongosh', '--quiet', '--nodb', '--eval', script], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error('No se pudo comprobar MongoDB; diagnostico sensible omitido');
  try { return JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1)); }
  catch { throw new Error('Respuesta de comprobacion MongoDB no valida'); }
}
(async () => {
  const admin = await token('admin.prueba', 'KEYCLOAK_TEST_ADMIN_PASSWORD');
  const operator = await token('operador.prueba', 'KEYCLOAK_TEST_OPERATOR_PASSWORD');
  const baseline = await graphql('{ totalUsuarios miembros { id habilitado } }', {}, admin);
  const initialMongo = mongo('fixture-not-created');
  const countBefore = initialMongo.total;
  const qrCountBefore = initialMongo.qrTotal;
  let memberId;
  let original;
  let qrCode;
  const setState = async enabled => {
    const result = await graphql('mutation($id: ID!, $habilitado: Boolean!) { cambiarHabilitacionMiembro(id: $id, habilitado: $habilitado) { habilitado } }',
      { id: memberId, habilitado: enabled }, admin);
    assert.equal(result.cambiarHabilitacionMiembro.habilitado, enabled);
  };
  try {
    const created = await graphql('mutation($input: MiembroInput!) { crearMiembroSinAuth(input: $input) { id habilitado } }', {
      input: { nombre: 'PruebaAccesos', apellido: 'REST', direccion: 'Fixture temporal', telefono: '0000000',
        email: 'accesos-' + crypto.randomUUID() + '@example.invalid', password: crypto.randomBytes(24).toString('base64url') }
    }, admin);
    memberId = created.crearMiembroSinAuth.id;
    original = created.crearMiembroSinAuth.habilitado;
    await setState(false);
    assert.equal((await issueQr(memberId, operator)).status, 403);
    assert.equal((await issueQr(memberId)).status, 401);
    assert.equal(mongo(memberId).ownQr, null);
    const first = await issueQr(memberId, admin);
    assert.equal(first.status, 201);
    assert.equal(first.cache, 'no-store');
    qrCode = first.body.qrCode;
    assert(typeof qrCode === 'string' && /^[A-Za-z0-9_-]{43}$/.test(qrCode), 'Formato QR no valido');
    const firstCode = qrCode;
    const replaced = await issueQr(memberId, admin);
    assert.equal(replaced.status, 201);
    qrCode = replaced.body.qrCode;
    assert(qrCode !== firstCode, 'El reemplazo debe generar un codigo distinto');
    const storedState = mongo(memberId);
    assert.equal(storedState.qrIndexUnique, true);
    const stored = storedState.ownQr;
    assert(stored.hash === crypto.createHash('sha256').update(qrCode).digest('hex'), 'Hash persistido incorrecto');
    assert(!JSON.stringify(stored).includes(qrCode), 'Codigo QR plano en persistencia');
    assert.deepEqual(Object.keys(stored).sort(), ['_id','hash','updatedAt','updatedBy'].sort());
    const unknown = crypto.randomBytes(32).toString('base64url');
    for (const invalid of [firstCode, unknown]) {
      assert.equal((await rest('ingreso', invalid, operator)).status, 404);
      assert.equal((await rest('egreso', invalid, operator)).status, 404);
    }
    assert.equal((await issueQr(memberId, admin, 3002)).status, 503);
    assert(mongo(memberId).ownQr.hash === stored.hash, 'Fallo GraphQL reemplazo el hash');
    for (const operation of ['ingreso', 'egreso']) for (const body of [{}, { miembroId: memberId }, { miembroId: memberId, qrCode }]) {
      const invalidInput = await fetch('http://localhost:3001/accesos/' + operation, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + operator }, body: JSON.stringify(body)
      });
      assert.equal(invalidInput.status, 400);
    }
    console.log('QR: emision ADMINISTRADOR, hash sin codigo plano, reemplazo y desconocido 404; OPERADOR 403; miembroId publico 400.');
    assert.equal((await rest('ingreso', qrCode)).status, 401);
    assert.equal((await rest('egreso', qrCode)).status, 401);
    assert.equal((await rest('ingreso', qrCode, 'invalid-token')).status, 401);
    assert.equal((await rest('ingreso', qrCode, admin)).status, 403);
    assert.equal(mongo(memberId).own, 0);
    console.log('Sin sesion / JWT invalido: 401; rol distinto de OPERADOR: 403; cero visitas.');
    assert.equal((await rest('ingreso', qrCode, operator)).status, 403);
    assert.equal(mongo(memberId).own, 0);
    console.log('Miembro deshabilitado: 403; cero visitas creadas.');
    await setState(true);
    const entry = await rest('ingreso', qrCode, operator);
    assert.equal(entry.status, 201);
    assert.equal(entry.body.abierta, true);
    assert.equal(entry.body.salida, null);
    assert.equal(mongo(memberId).open, 1);
    assert.equal((await rest('ingreso', qrCode, operator)).status, 409);
    assert.equal(mongo(memberId).open, 1);
    assert.equal(mongo(memberId).own, 1);
    console.log('Ingreso repetido con QR: 409; visita original sigue abierta, sin alternar ni cerrar.');
    const previousCode = qrCode;
    const rotated = await issueQr(memberId, admin);
    assert.equal(rotated.status, 201);
    qrCode = rotated.body.qrCode;
    assert.equal((await rest('egreso', previousCode, operator)).status, 404);
    assert.equal((await rest('ingreso', previousCode, operator)).status, 404);
    assert.equal(mongo(memberId).open, 1);
    await setState(false);
    const exit = await rest('egreso', qrCode, operator);
    assert.equal(exit.status, 200);
    assert.equal(exit.body.id, entry.body.id);
    assert.equal(exit.body.abierta, false);
    assert(!!exit.body.salida);
    assert.equal(mongo(memberId).open, 0);
    console.log('QR vigente: ingreso 201 y egreso 200 tras deshabilitar; QR reemplazado invalido y nuevo cierra la misma visita.');
    await setState(true);
    const concurrent = await Promise.all([rest('ingreso', qrCode, operator), rest('ingreso', qrCode, operator)]);
    assert.deepEqual(concurrent.map(result => result.status).sort(), [201, 409]);
    const state = mongo(memberId);
    assert.equal(state.open, 1);
    assert.equal(state.own, 2);
    assert.equal(state.indexUnique, true);
    assert.deepEqual(state.partial, { abierta: true });
    console.log('Dos ingresos simultaneos: 201 y 409; exactamente una visita abierta; indice parcial unico comprobado.');
    await setState(false);
    assert.equal((await rest('egreso', qrCode, operator, 3002)).status, 200);
    assert.equal(mongo(memberId).open, 0);
    await setState(true);
    const beforeFailure = mongo(memberId).own;
    assert.equal((await rest('ingreso', qrCode, operator, 3002)).status, 503);
    assert.equal(mongo(memberId).own, beforeFailure);
    assert.equal(mongo(memberId).open, 0);
    console.log('GraphQL inaccesible: ingreso 503 sin insertar; egreso permitido aun sin GraphQL.');
    assert.equal((await rest('egreso', qrCode, operator)).status, 409);
  } finally {
    if (memberId) {
      try {
        await setState(original);
        const saved = await graphql('query($id: ID!) { miembro(id: $id) { habilitado } }', { id: memberId }, admin);
        assert.equal(saved.miembro.habilitado, original);
        console.log('Estado original del miembro restaurado y verificado.');
      } finally {
        try { mongo(memberId, true); }
        finally {
          const deleted = await graphql('mutation($id: ID!) { eliminarMiembro(id: $id) }', { id: memberId }, admin);
          assert.equal(deleted.eliminarMiembro, true);
        }
      }
    }
    const after = await graphql('{ totalUsuarios miembros { id habilitado } }', {}, admin);
    assert.deepEqual(after, baseline);
    assert.equal(mongo('fixture-cleaned').total, countBefore);
    assert.equal(mongo('fixture-cleaned').qrTotal, qrCountBefore);
    console.log('Fixture, cuenta y visitas de prueba retirados; datos anteriores conservados.');
  }
})().catch(error => { console.error('Prueba QR fallida; revisar el caso anterior sin publicar codigos o credenciales.'); process.exitCode = 1; });
