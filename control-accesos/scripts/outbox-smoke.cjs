// Outbox HTTP/Mongo/Rabbit reales. No imprime tokens, QR ni credenciales.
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
function docker(...args) {
  const result = cp.spawnSync('docker', args, { encoding: 'utf8', timeout: 90000 });
  if (result.status !== 0) throw new Error('Operacion Docker fallida; diagnostico sensible omitido');
  return result.stdout;
}
function events(memberId) {
  const script = '(async()=>{const c=new Mongo("mongodb://127.0.0.1:27017");await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);const visits=await c.getDB(' + JSON.stringify(local.ACCESS_MONGO_DATABASE) + ').visitas.find({miembroId:'+JSON.stringify(memberId)+'}).toArray();print(JSON.stringify(visits.map(v=>({id:v._id.toString(),entrada:v.entrada,salida:v.salida,abierta:v.abierta,outbox:v.outbox}))));})();';
  return JSON.parse(docker('exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script).trim().split(/\r?\n/).at(-1));
}
function brokerMessages() {
  // Diagnostico unicamente: basic.get de Management con requeue, nunca ack/eliminar.
  const script = `(async()=>{const u=new URL(process.env.RABBITMQ_URL);const response=await fetch('http://rabbitmq:15672/api/queues/%2F/accesos.eventos.pendientes/get',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(decodeURIComponent(u.username)+':'+decodeURIComponent(u.password)).toString('base64'),'Content-Type':'application/json'},body:JSON.stringify({count:10000,ackmode:'ack_requeue_true',encoding:'auto',truncate:5000})});if(!response.ok)process.exit(2);const body=await response.json();console.log(JSON.stringify(body.map(m=>({payload:JSON.parse(m.payload),messageId:m.properties.message_id,persistent:m.properties.delivery_mode===2}))));})().catch(()=>process.exit(2));`;
  return JSON.parse(docker('exec','control-accesos','node','-e',script).trim());
}
async function until(check, label) {
  const end = Date.now()+60000;
  while(Date.now()<end) {
    try { if(await check()) return; } catch {}
    await new Promise(r=>setTimeout(r,500));
  }
  throw new Error('Tiempo agotado: '+label);
}
(async()=>{
  const admin=await token('admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD');
  const operator=await token('operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD');
  const baseline=await graphql('{ totalUsuarios miembros { id habilitado } }',{},admin);
  let memberId, original, brokerStopped=false;
  const setState=async habilitado=>graphql('mutation($id: ID!, $habilitado: Boolean!) { cambiarHabilitacionMiembro(id:$id, habilitado:$habilitado) { habilitado } }',{id:memberId,habilitado},admin);
  try {
    const created=await graphql('mutation($input: MiembroInput!) { crearMiembroSinAuth(input:$input) { id habilitado } }',{
      input:{nombre:'PruebaOutbox',apellido:'Temporal',direccion:'Fixture temporal',telefono:'0000000',email:'outbox-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}
    },admin);
    memberId=created.crearMiembroSinAuth.id; original=created.crearMiembroSinAuth.habilitado;
    const issued=await issueQr(memberId,admin); assert.equal(issued.status,201);
    const qr=issued.body.qrCode;
    await setState(false);
    assert.equal((await rest('ingreso',qr,operator)).status,403);
    assert.deepEqual(events(memberId),[]);
    assert.equal((await rest('ingreso',qr)).status,401);
    assert.deepEqual(events(memberId),[]);
    console.log('Ingreso deshabilitado 403 y sin sesion 401: sin visita ni evento.');
    await setState(true);
    assert.equal((await rest('ingreso',qr,operator)).status,201);
    assert.equal((await rest('ingreso',qr,operator)).status,409);
    assert.equal(events(memberId)[0].outbox.length,1);
    assert.equal((await rest('egreso',qr,operator)).status,200);
    await until(()=>events(memberId).flatMap(v=>v.outbox).every(e=>e.sentAt),'confirmaciones iniciales');
    const initial=events(memberId)[0];
    assert.equal(initial.outbox.length,2);
    assert.equal(initial.outbox[0].fecha,initial.entrada);
    assert.equal(initial.outbox[1].fecha,initial.salida);
    assert.deepEqual(initial.outbox.map(e=>e.tipo),['IngresoConfirmado','EgresoConfirmado']);
    console.log('Ingreso 201 y egreso 200: dos eventos atomicos, fechas coinciden, enviados tras confirmacion. Duplicado 409 sin nuevo evento.');
    docker('stop','control-accesos-rabbitmq'); brokerStopped=true;
    assert.equal((await rest('ingreso',qr,operator)).status,201);
    assert.equal((await rest('egreso',qr,operator)).status,200);
    await new Promise(r=>setTimeout(r,6500));
    let snapshot=events(memberId);
    const pending=snapshot.flatMap(v=>v.outbox).filter(e=>!e.sentAt);
    assert.equal(pending.length,2);
    const stable=pending.map(e=>e.eventId);
    docker('restart','control-accesos');
    await until(async()=> (await fetch('http://localhost:3001/health')).ok,'reinicio NestJS');
    assert.deepEqual(events(memberId).flatMap(v=>v.outbox).filter(e=>!e.sentAt).map(e=>e.eventId),stable);
    console.log('RabbitMQ detenido: ingreso/egreso confirmados, dos pendientes durables con igual eventId tras reintentos y reinicio NestJS.');
    docker('start','control-accesos-rabbitmq'); brokerStopped=false;
    await until(()=>events(memberId).flatMap(v=>v.outbox).every(e=>e.sentAt),'recuperacion RabbitMQ');
    snapshot=events(memberId);
    const all=snapshot.flatMap(v=>v.outbox);
    assert.equal(all.length,4);
    assert.deepEqual(all.slice(2).map(e=>e.eventId),stable);
    const messages=brokerMessages().filter(m=>all.some(e=>e.eventId===m.payload.eventId));
    assert.equal(new Set(messages.map(m=>m.payload.eventId)).size,4);
    for(const e of all){
      const message=messages.find(m=>m.payload.eventId===e.eventId);
      assert(message && message.persistent);
      assert.equal(message.messageId,e.eventId);
      assert.deepEqual(message.payload,{eventId:e.eventId,tipo:e.tipo,visitaId:e.visitaId,fecha:e.fecha});
    }
    console.log('RabbitMQ recuperado: 4/4 eventos presentes en cola durable, persistentes, IDs estables y solo eventId/tipo/visitaId/fecha. Cero pendientes.');
  } finally {
    if(brokerStopped) docker('start','control-accesos-rabbitmq');
    if(memberId){
      await setState(original);
      const saved=await graphql('query($id:ID!){miembro(id:$id){habilitado}}',{id:memberId},admin);
      assert.equal(saved.miembro.habilitado,original);
      const pending=events(memberId).flatMap(v=>v.outbox).some(e=>!e.sentAt);
      if(pending) console.error('Fixture conservado con eventos pendientes para no perderlos; estado de habilitacion restaurado.');
      else {
        mongo(memberId,true);
        assert.equal((await graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:memberId},admin)).eliminarMiembro,true);
        assert.deepEqual(await graphql('{ totalUsuarios miembros { id habilitado } }',{},admin),baseline);
        console.log('Estado restaurado, fixture retirado; cola sin purgar y datos anteriores conservados.');
      }
    }
  }
})().catch(error=>{console.error('Prueba outbox fallida: '+(error.code==='ERR_ASSERTION'?'asercion incumplida':error.message));process.exitCode=1;});
