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
function docker(...args) {
  const result=cp.spawnSync('docker',args,{encoding:'utf8',timeout:90000});
  if(result.status!==0)throw new Error('Operacion Docker fallida; diagnostico sensible omitido');
  return result.stdout;
}
function probe(keys=[]) {
  const result=cp.spawnSync('docker',['exec','-i','biblioteca-analytics-api','php','scripts/probe.php'],{input:JSON.stringify({keys}),encoding:'utf8',timeout:20000});
  if(result.status!==0)throw new Error('Consulta de proyeccion fallida');
  return JSON.parse(result.stdout);
}
function publish(events) {
  const script=`(async()=>{const amqp=require('amqplib');const c=await amqp.connect(process.env.RABBITMQ_URL);const ch=await c.createConfirmChannel();for(const e of ${JSON.stringify(events)})await new Promise((resolve,reject)=>ch.publish('accesos.eventos',e.tipo==='IngresoConfirmado'?'accesos.ingreso':'accesos.egreso',Buffer.from(JSON.stringify(e)),{persistent:true,mandatory:true,contentType:'application/json',messageId:e.eventId},error=>error?reject(error):resolve()));await c.close();})().catch(()=>process.exit(2));`;
  docker('exec','control-accesos','node','-e',script);
}
async function occupancy(accessToken) {
  const r=await fetch('http://localhost:8003/ocupacion',{headers:accessToken?{Authorization:'Bearer '+accessToken}:{},signal:AbortSignal.timeout(15000)});
  return {status:r.status,body:await r.json()};
}
async function until(check,label) {
  const deadline=Date.now()+60000;
  while(Date.now()<deadline){try{if(await check())return;}catch{} await new Promise(r=>setTimeout(r,400));}
  throw new Error('Tiempo agotado: '+label);
}
function queueState(){
  const script=`(async()=>{const u=new URL(process.env.RABBITMQ_URL);const r=await fetch('http://rabbitmq:15672/api/queues/%2F/accesos.eventos.pendientes',{headers:{Authorization:'Basic '+Buffer.from(decodeURIComponent(u.username)+':'+decodeURIComponent(u.password)).toString('base64')}});if(!r.ok)process.exit(2);const b=await r.json();console.log(JSON.stringify({ready:b.messages_ready,unacked:b.messages_unacknowledged}));})().catch(()=>process.exit(2));`;
  return JSON.parse(docker('exec','control-accesos','node','-e',script).trim());
}
(async()=>{
  const admin=await token('admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD');
  const operator=await token('operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD');
  await until(async()=> (await occupancy(admin)).status===200,'API Keycloak');
  await until(()=>{const q=queueState();return q.ready===0&&q.unacked===0;},'drenar mensajes originales');
  assert.equal((await occupancy()).status,401);
  assert.equal((await occupancy('invalid-token')).status,401);
  const {connectAdmin}=require('../../keycloak/configure-angular.cjs');
  const keycloak=await connectAdmin();
  const username='analytics-sin-rol-'+crypto.randomUUID();
  let userId;
  try {
    await keycloak('/users','POST',{username,enabled:true,emailVerified:true,
      firstName:'Prueba',lastName:'Temporal',email:username+'@example.invalid',requiredActions:[]});
    [userId]=(await keycloak('/users?username='+encodeURIComponent(username)+'&exact=true')).map(u=>u.id);
    assert(userId);
    const password=crypto.randomBytes(30).toString('base64url');
    await keycloak('/users/'+userId+'/reset-password','PUT',{type:'password',value:password,temporary:false});
    const login=await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token',{
      method:'POST',body:new URLSearchParams({grant_type:'password',client_id:'biblioteca-backend',username,password})});
    const result=await login.json();assert(login.ok&&result.access_token,'Login de fixture sin rol fallido');
    assert.equal((await occupancy(result.access_token)).status,403);
  } finally { if(userId)await keycloak('/users/'+userId,'DELETE'); }
  const start=await occupancy(admin);
  assert.equal(start.status,200);
  const baseline=start.body.ocupacion;
  assert.equal((await occupancy(operator)).body.ocupacion,baseline);
  console.log('GET /ocupacion: ADMINISTRADOR y OPERADOR 200; sin sesion/token invalido 401; usuario sin rol 403. Cola original procesada sin purgar.');
  const before=await graphql('{totalUsuarios miembros{id habilitado}}',{},admin);
  let memberId,original,qr,consumerStopped=false,dynamoStopped=false,visitId;
  const synthetic=[];
  const setState=async habilitado=>graphql('mutation($id:ID!,$habilitado:Boolean!){cambiarHabilitacionMiembro(id:$id,habilitado:$habilitado){habilitado}}',{id:memberId,habilitado},admin);
  const makeEvent=(tipo,visitaId)=>({eventId:crypto.randomUUID(),tipo,visitaId,fecha:new Date().toISOString()});
  try {
    const created=await graphql('mutation($input:MiembroInput!){crearMiembroSinAuth(input:$input){id habilitado}}',{
      input:{nombre:'PruebaAnalitica',apellido:'Temporal',direccion:'Fixture temporal',telefono:'0000000',email:'analytics-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}
    },admin);
    memberId=created.crearMiembroSinAuth.id;original=created.crearMiembroSinAuth.habilitado;
    await setState(true);const issued=await issueQr(memberId,admin);assert.equal(issued.status,201);qr=issued.body.qrCode;
    const entry=await rest('ingreso',qr,operator);assert.equal(entry.status,201);visitId=entry.body.id;
    await until(async()=> (await occupancy(operator)).body.ocupacion===baseline+1,'ingreso real');
    assert.equal((await rest('ingreso',qr,operator)).status,409);
    const exit=await rest('egreso',qr,operator);assert.equal(exit.status,200);
    await until(async()=> (await occupancy(admin)).body.ocupacion===baseline,'egreso real');
    console.log('NestJS real: ingreso 201 aumenta ocupacion en 1; duplicado 409 sin efecto; egreso 200 devuelve al conteo inicial.');
    const id=crypto.randomBytes(12).toString('hex');synthetic.push(id);
    const lateExit=makeEvent('EgresoConfirmado',id),lateEntry=makeEvent('IngresoConfirmado',id);
    publish([lateExit]);
    await until(()=>probe(['EVENT#'+lateExit.eventId]).items['EVENT#'+lateExit.eventId]!==null,'egreso primero');
    publish([lateEntry,lateEntry]);
    await until(()=>probe(['EVENT#'+lateEntry.eventId]).items['EVENT#'+lateEntry.eventId]!==null,'ingreso tardio duplicado');
    const state=probe(['VISIT#'+id]).items['VISIT#'+id];
    assert.equal(state.ingreso.BOOL,true);assert.equal(state.egreso.BOOL,true);
    assert.equal((await occupancy(admin)).body.ocupacion,baseline);
    console.log('Egreso antes de ingreso y duplicado del mismo eventId: ambas marcas guardadas, visita cerrada y ocupacion sin cambios.');
    // Mensaje pendiente durante reinicio; la deduplicacion persiste en DynamoDB.
    docker('stop','biblioteca-analytics-consumer');consumerStopped=true;
    const id2=crypto.randomBytes(12).toString('hex');synthetic.push(id2);
    const pending=makeEvent('IngresoConfirmado',id2);
    publish([pending,pending,lateEntry]);
    assert.equal(probe(['EVENT#'+pending.eventId]).items['EVENT#'+pending.eventId],null);
    docker('start','biblioteca-analytics-consumer');consumerStopped=false;
    await until(async()=> (await occupancy(operator)).body.ocupacion===baseline+1,'reinicio consumidor');
    assert(probe(['EVENT#'+pending.eventId]).items['EVENT#'+pending.eventId]);
    publish([makeEvent('EgresoConfirmado',id2)]);
    await until(async()=> (await occupancy(admin)).body.ocupacion===baseline,'cierre tras reinicio');
    console.log('Reinicio consumidor: pendientes recuperados; duplicados nuevos y anteriores no suman dos veces.');
    docker('stop','biblioteca-analytics-dynamodb');dynamoStopped=true;
    const id3=crypto.randomBytes(12).toString('hex');synthetic.push(id3);
    const unavailable=makeEvent('IngresoConfirmado',id3);publish([unavailable]);
    await new Promise(r=>setTimeout(r,4000));
    const q=queueState();assert(q.ready+q.unacked>=1,'Evento perdido mientras DynamoDB no estaba disponible');
    assert.equal((await occupancy(admin)).status,503);
    docker('restart','biblioteca-analytics-consumer');
    docker('start','biblioteca-analytics-dynamodb');dynamoStopped=false;
    await until(()=>probe(['EVENT#'+unavailable.eventId]).items['EVENT#'+unavailable.eventId]!==null,'DynamoDB recuperado');
    await until(async()=> (await occupancy(admin)).body.ocupacion===baseline+1,'recuperacion sin perdida');
    publish([makeEvent('EgresoConfirmado',id3)]);
    await until(async()=> (await occupancy(operator)).body.ocupacion===baseline,'cierre ultimo fixture');
    await until(()=>{const q=queueState();return q.ready===0&&q.unacked===0;},'ACK finales');
    console.log('DynamoDB caido: mensaje sin ACK, API 503; recuperacion y reinicio sin perdida. Cola final: 0 listos, 0 sin ACK.');
  } finally {
    if(dynamoStopped)docker('start','biblioteca-analytics-dynamodb');
    if(consumerStopped)docker('start','biblioteca-analytics-consumer');
    if(memberId){
      if(qr){const closed=await rest('egreso',qr,operator);assert([200,409].includes(closed.status));}
      await setState(original);
      assert.equal((await graphql('query($id:ID!){miembro(id:$id){habilitado}}',{id:memberId},admin)).miembro.habilitado,original);
      // No retirar la visita Mongo hasta que el productor haya confirmado sus eventos.
      await until(()=>{
        const script='(async()=>{const c=new Mongo("mongodb://127.0.0.1:27017");await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);print(await c.getDB('+JSON.stringify(local.ACCESS_MONGO_DATABASE)+').visitas.countDocuments({miembroId:'+JSON.stringify(memberId)+',outbox:{$elemMatch:{sentAt:null}}}));})();';
        return docker('exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script).trim()==='0';
      },'outbox fixture confirmado');
      mongo(memberId,true);
      assert.equal((await graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:memberId},admin)).eliminarMiembro,true);
      assert.deepEqual(await graphql('{totalUsuarios miembros{id habilitado}}',{},admin),before);
    }
    // Cerrar fixtures sinteticos, preservando recibos de deduplicacion y mensajes.
    if(synthetic.length)publish(synthetic.map(id=>makeEvent('EgresoConfirmado',id)));
    await until(async()=> (await occupancy(admin)).body.ocupacion===baseline,'ocupacion restaurada');
    console.log('Estado de miembro restaurado, fixture retirado y ocupacion inicial conservada; recibos persistentes sin purgar cola.');
  }
})().catch(error=>{console.error('Prueba analitica fallida: '+(error.code==='ERR_ASSERTION'?error.message.split('\n')[0]:error.message));process.exitCode=1;});
