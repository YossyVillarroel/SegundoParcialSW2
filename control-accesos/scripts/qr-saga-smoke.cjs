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
function docker(...args){const r=cp.spawnSync('docker',args,{encoding:'utf8',timeout:90000});if(r.status!==0)throw new Error('Operacion Docker fallida; diagnostico sensible omitido');return r.stdout;}
async function until(check,label){const end=Date.now()+60000;while(Date.now()<end){try{if(await check())return;}catch{}await new Promise(r=>setTimeout(r,500));}throw new Error('Tiempo agotado: '+label);}
function probe(mode,member,sagaId,accessToken){
 const code=fs.readFileSync(path.join(__dirname,'qr-saga-probe.mjs'),'utf8');
 const r=cp.spawnSync('docker',['exec','-i','control-accesos','node','--input-type=module','-e',code],{encoding:'utf8',input:JSON.stringify({mode,member,sagaId,token:accessToken}),timeout:30000});
 if(r.status!==0)throw new Error('Fallo del probe SAGA; no se imprimen datos sensibles');return JSON.parse(r.stdout.trim());
}
async function issue(member,sagaId,accessToken){const r=await fetch('http://localhost:3001/miembros/'+member+'/qr',{method:'POST',headers:{'Content-Type':'application/json',...(accessToken?{Authorization:'Bearer '+accessToken}:{})},body:JSON.stringify({sagaId})});return {status:r.status,body:await r.json()};}
async function participant(id,accessToken,method='GET',member,suffix=''){
 const r=await fetch('http://localhost:8082/api/qr-replacements/'+id+suffix,{method,headers:{'Content-Type':'application/json',...(accessToken?{Authorization:'Bearer '+accessToken}:{})},...(member?{body:JSON.stringify({miembroId:member})}:{})});
 const text=await r.text();return {status:r.status,body:text?JSON.parse(text):{}};
}
function pgCount(id){assert(/^[a-f0-9-]{36}$/.test(id));const sql="SELECT count(*) FROM qr_reemplazo_saga WHERE saga_id='"+id+"'";return Number(docker('exec','biblioteca-ge-postgres-test','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"','sh',sql).trim());}
function sagaState(member,id,cleanup=false){
 assert(/^[1-9][0-9]*$/.test(member));const script='(async()=>{const c=new Mongo("mongodb://127.0.0.1:27017/?directConnection=true");await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);const db=c.getDB('+JSON.stringify(local.ACCESS_MONGO_DATABASE)+');'+(cleanup?'await db.qr_sagas.deleteMany({miembroId:'+JSON.stringify(member)+'});':'')+'const s=await db.qr_sagas.findOne({_id:'+JSON.stringify(id)+'});print(JSON.stringify({state:s?.state,newHashPresent:!!s?.newHash,active:await db.qr_sagas.countDocuments({miembroId:'+JSON.stringify(member)+',state:{$nin:["COMPLETED","CANCELLED"]}}),pendingEvents:await db.visitas.countDocuments({miembroId:'+JSON.stringify(member)+',outbox:{$elemMatch:{sentAt:null}}})}));})();';
 return JSON.parse(docker('exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script).trim());
}
(async()=>{
 let admin=await token('admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD'),operator=await token('operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD');
 const baseline=await graphql('{totalUsuarios miembros{id habilitado}}',{},admin);
 let member,original,code,lastSaga;
 const refresh=async()=>{admin=await token('admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD');operator=await token('operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD');};
 const setState=async habilitado=>graphql('mutation($id:ID!,$habilitado:Boolean!){cambiarHabilitacionMiembro(id:$id,habilitado:$habilitado){habilitado}}',{id:member,habilitado},admin);
 const works=async current=>{assert.equal((await rest('ingreso',current,operator)).status,201);assert.equal((await rest('egreso',current,operator)).status,200);};
 try{
  const created=await graphql('mutation($input:MiembroInput!){crearMiembroSinAuth(input:$input){id habilitado}}',{input:{nombre:'PruebaSagaQR',apellido:'Temporal',direccion:'Fixture temporal',telefono:'0000000',email:'saga-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}},admin);
  member=created.crearMiembroSinAuth.id;original=created.crearMiembroSinAuth.habilitado;await setState(true);
  const initialId=crypto.randomUUID();lastSaga=initialId;
  assert.equal((await issue(member,initialId)).status,401);assert.equal((await issue(member,initialId,operator)).status,403);
  assert.equal((await participant(initialId)).status,401);assert.equal((await participant(initialId,operator)).status,403);
  const initial=await issue(member,initialId,admin);assert.equal(initial.status,201);assert.equal(initial.body.estado,'COMPLETED');code=initial.body.qrCode;
  assert.equal((await participant(initialId,admin)).status,404);assert.equal(pgCount(initialId),0);
  assert.equal((await issue(member,initialId,admin)).body.qrCode===code,true);
  console.log('Emision inicial conservada sin registro PG; replay estable; Nest y participante rechazan sin sesion y OPERADOR.');
  const successId=crypto.randomUUID();lastSaga=successId;const old=code;
  const success=await issue(member,successId,admin);assert.equal(success.status,201);assert.equal(success.body.estado,'COMPLETED');code=success.body.qrCode;assert(code!==old);
  assert.equal((await participant(successId,admin)).body.estado,'CONFIRMED');assert.equal(pgCount(successId),1);
  assert.equal((await rest('ingreso',old,operator)).status,404);await works(code);
  assert.equal((await issue(member,successId,admin)).body.qrCode===code,true);assert.equal(pgCount(successId),1);
  console.log('Exito: PREPARED -> PG_REGISTERED -> ACTIVATED -> COMPLETED; PostgreSQL CONFIRMED unico, QR anterior invalido y nuevo operativo.');
  await refresh();const failedId=crypto.randomUUID();lastSaga=failedId;
  const failed=probe('fail-after-register',member,failedId,admin);
  assert.equal(failed.state,'CANCELLED');assert.equal(failed.outcome,'SagaCancelled');assert.equal(failed.newHashPresent,false);assert.equal(failed.oldStillActive,true);assert.equal(failed.candidateActive,false);
  assert.equal((await participant(failedId,admin)).body.estado,'CANCELLED');assert.equal(pgCount(failedId),1);
  assert.equal((await issue(member,failedId,admin)).status,409);await works(code);
  console.log('Fallo definitivo tras registro PG: COMPENSATING -> CANCELLED; PG CANCELLED, candidato descartado y QR anterior permite ingreso/egreso.');
  const lostId=crypto.randomUUID();lastSaga=lostId;
  const lost=probe('lose-prepare',member,lostId,admin);assert.equal(lost.state,'PREPARED');assert.equal(lost.oldStillActive,true);assert.equal((await participant(lostId,admin)).body.estado,'PENDING');assert.equal(pgCount(lostId),1);
  docker('restart','control-accesos');await until(async()=> (await fetch('http://localhost:3001/health')).ok,'reinicio Nest');await refresh();
  const recovered=await issue(member,lostId,admin);assert.equal(recovered.status,201);const prior=code;code=recovered.body.qrCode;assert.equal(sagaState(member,lostId).state,'COMPLETED');assert.equal(pgCount(lostId),1);assert.equal((await participant(lostId,admin)).body.estado,'CONFIRMED');
  assert.equal((await rest('ingreso',prior,operator)).status,404);await works(code);
  console.log('Respuesta de prepare perdida tras commit real: PREPARED/PENDING durables; reinicio y mismo sagaId recuperan por consulta, sin compensar ni duplicar PG.');
  const lostConfirmId=crypto.randomUUID();lastSaga=lostConfirmId;
  const lostConfirm=probe('lose-confirm',member,lostConfirmId,admin);assert.equal(lostConfirm.state,'ACTIVATED');assert.equal((await participant(lostConfirmId,admin)).body.estado,'CONFIRMED');
  docker('restart','control-accesos');await until(async()=> (await fetch('http://localhost:3001/health')).ok,'segundo reinicio');await refresh();
  const final=await issue(member,lostConfirmId,admin);assert.equal(final.status,201);code=final.body.qrCode;assert.equal(pgCount(lostConfirmId),1);await works(code);
  console.log('Respuesta final de PG perdida: ACTIVATED se recupera a COMPLETED tras reinicio; nunca se compensa despues de activar.');
  const tombstone=crypto.randomUUID();assert.equal((await participant(tombstone,admin,'POST',member,'/cancel')).body.estado,'CANCELLED');assert.equal((await participant(tombstone,admin,'PUT',member)).status,409);assert.equal(pgCount(tombstone),1);
  const concurrentId=crypto.randomUUID();lastSaga=concurrentId;
  const concurrent=await Promise.all([issue(member,concurrentId,admin),issue(member,concurrentId,admin)]);assert(concurrent.every(r=>r.status===201));assert(concurrent[0].body.qrCode===concurrent[1].body.qrCode);code=concurrent[0].body.qrCode;assert.equal(pgCount(concurrentId),1);await works(code);
  console.log('Idempotencia concurrente: un registro PG y mismo QR; cancelacion anticipada impide prepare tardio.');
 }finally{
  await refresh();if(member){
   if(code)await rest('egreso',code,operator);
   await setState(original);
   await until(()=>sagaState(member,lastSaga).pendingEvents===0,'outbox fixture');
   if(sagaState(member,lastSaga).active){console.error('Fixture conservado: hay SAGA pendiente; estado del miembro restaurado.');}
   else{sagaState(member,lastSaga,true);mongo(member,true);assert.equal((await graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:member},admin)).eliminarMiembro,true);assert.deepEqual(await graphql('{totalUsuarios miembros{id habilitado}}',{},admin),baseline);console.log('Estado restaurado y solo fixture retirado; miembros previos y volumenes conservados.');}
  }
 }
})().catch(error=>{console.error('Prueba SAGA fallida: '+(error.code==='ERR_ASSERTION'?error.message.split('\n')[0]:error.message));process.exitCode=1;});
