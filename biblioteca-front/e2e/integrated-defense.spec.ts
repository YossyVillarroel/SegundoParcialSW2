import {test,expect,Page,BrowserContext} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import cp from 'node:child_process';
const root=path.resolve(__dirname,'../..');
function env(name:string){return Object.fromEntries(fs.readFileSync(path.join(root,name),'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));}
const secrets=env('.env.keycloak'),mongoEnv=env('.env.control-accesos');
const graph='http://localhost:9000/api/gestion/graphql';
const mutation='mutation($id:ID!,$habilitado:Boolean!){cambiarHabilitacionMiembro(id:$id,habilitado:$habilitado){id habilitado}}';
function docker(args:string[],input?:string){const r=cp.spawnSync('docker',args,{input,encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});if(r.status!==0)throw new Error('Diagnostico Docker del fixture fallido; salida sensible omitida.');return r.stdout.trim();}
function analytics(input:object){const code=fs.readFileSync(path.join(__dirname,'helpers/integrated-analytics.php'),'utf8').replace(/^<\?php\s*/,'');return JSON.parse(docker(['exec','-i','biblioteca-analytics-api','php','-r',code],JSON.stringify(input)));}
let memberId:string|undefined;
const operationIds=new Set<string>();
function mongo(action:'snapshot'|'own'|'cleanup'){
  if(action!=='snapshot'&&!/^[1-9][0-9]*$/.test(memberId||''))throw new Error('Fixture sin ID valido');
  const script=`(async()=>{const c=new Mongo('mongodb://127.0.0.1:27017/?directConnection=true');await c.getDB('admin').auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);const db=c.getDB(${JSON.stringify(mongoEnv.ACCESS_MONGO_DATABASE)});const id=${JSON.stringify(memberId||'')};const ids=${JSON.stringify([...operationIds])};
    if(${JSON.stringify(action)}==='snapshot'){const hashes={};for(const name of ['visitas','miembro_qr','operaciones','qr_sagas']){const docs=await db.getCollection(name).find({}).sort({_id:1}).toArray();hashes[name]={count:docs.length,digest:require('crypto').createHash('sha256').update(EJSON.stringify(docs,{relaxed:false})).digest('hex')};}print(JSON.stringify(hashes));return;}
    const col=db.getCollection('visitas');const docs=await col.find({miembroId:id}).toArray();
    if(${JSON.stringify(action)}==='cleanup'){if(docs.some(v=>v.abierta||(v.outbox||[]).some(e=>!e.sentAt)))throw Error('Fixture no cerrado/publicado');await col.deleteMany({miembroId:id});await db.miembro_qr.deleteOne({_id:id});await db.qr_sagas.deleteMany({miembroId:id});await db.operaciones.deleteMany({'result.miembroId':id});}
    const remaining=await col.find({miembroId:id}).toArray();print(JSON.stringify({visits:remaining.map(v=>({id:v._id.toHexString(),open:v.abierta,entry:v.entrada.toISOString(),exit:v.salida ? v.salida.toISOString() : null,events:(v.outbox||[]).map(e=>({eventId:e.eventId,type:e.tipo,fecha:e.fecha,sent:!!e.sentAt}))})),receipts:await db.operaciones.countDocuments({'result.miembroId':id}),qr:await db.miembro_qr.countDocuments({_id:id}),sagas:await db.qr_sagas.countDocuments({miembroId:id})}));})();`;
  return JSON.parse(docker(['exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script]));
}
async function token(user='admin.prueba',key='KEYCLOAK_TEST_ADMIN_PASSWORD'){const response=await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({grant_type:'password',client_id:'biblioteca-backend',username:user,password:secrets[key]})});const body=await response.json();if(!body.access_token)throw new Error('No se pudo autenticar la cuenta de prueba');return body.access_token;}
async function graphql(query:string,variables:object={},bearer?:string){const r=await fetch(graph,{method:'POST',headers:{'Content-Type':'application/json',Authorization:bearer||'Bearer '+await token()},body:JSON.stringify({query,variables})});const body=await r.json();expect(body.errors).toBeUndefined();return body.data;}
async function login(page:Page,route:string,user:string,key:string){await page.goto('http://localhost:9000'+route);await page.locator('#shell-header').getByRole('button',{name:'Ingresar con Keycloak',exact:true}).click();await page.locator('#username').fill(user);await page.locator('#password').fill(secrets[key]);await page.locator('#kc-login').click();await expect(page).toHaveURL(new RegExp('localhost:9000'+route));}
async function camera(context:BrowserContext){
  // Reuses the canvas-stream approach of offline-access/qr-quality, with the
  // SAME issued QR in both clean and degraded frames. No real camera claimed.
  await context.addInitScript(()=>{
    let image:HTMLImageElement|undefined,degraded=false;
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const ctx=canvas.getContext('2d')!;
    function paint(){ctx.filter='none';ctx.fillStyle='white';ctx.fillRect(0,0,640,480);if(image){ctx.imageSmoothingEnabled=false;ctx.filter=degraded?'blur(9px) brightness(0.12)':'none';ctx.drawImage(image,176,96,288,288);ctx.filter='none';}}
    setInterval(paint,60);paint();
    (window as any).__defenseFrame=async(src:string,bad:boolean)=>{const next=new Image();next.src=src;await next.decode();image=next;degraded=bad;paint();};
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>canvas.captureStream(15)});
    Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{configurable:true,value:async()=>[{deviceId:'defense-camera',groupId:'local',kind:'videoinput',label:'Camara simulada',toJSON(){return {};}}]});
  });
}
async function queue(page:Page){return page.evaluate(()=>new Promise<any[]>((resolve,reject)=>{const r=indexedDB.open('biblioteca-access',1);r.onsuccess=()=>{const db=r.result;const get=db.transaction('operations').objectStore('operations').getAll();get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject();};r.onerror=()=>reject();}));}

test('integrada: ADMIN habilita, OPERADOR offline CNN, visita unica y K-Means con limpieza completa',async({browser})=>{
  test.setTimeout(240000);
  const beforeMembers=await graphql('{totalUsuarios miembros{id habilitado}}');
  const beforeAnalytics=analytics({action:'snapshot'}),beforeMongo=mongo('snapshot');
  const report:any={camera:'simulada',graphql:graph,graphql_backend:'http://localhost:8082/graphql',mutation:'cambiarHabilitacionMiembro'};
  const admin=await browser.newContext(),operator=await browser.newContext();await camera(operator);
  const adminPage=await admin.newPage(),page=await operator.newPage();
  let qr:string|undefined,png:string|undefined,bearer:string|undefined,visitId:string|undefined,completed=false;
  page.on('request',r=>{if(r.url().includes('/api/accesos/accesos/')){try{const id=r.postDataJSON()?.operationId;if(id)operationIds.add(id);}catch{}if(r.headers()['authorization'])bearer=r.headers()['authorization'];}});
  try{
    const created=await graphql('mutation($input:MiembroInput!){crearMiembroSinAuth(input:$input){id habilitado}}',{input:{nombre:'PruebaIntegrada',apellido:'Temporal',direccion:'Fixture temporal',telefono:'0000000',email:'integrada-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}});
    memberId=created.crearMiembroSinAuth.id;expect(created.crearMiembroSinAuth.habilitado).toBe(false);
    adminPage.on('dialog',d=>d.accept());await login(adminPage,'/administracion','admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD');
    const row=adminPage.locator(`tr[data-member-id="${memberId}"]`);await expect(row).toBeVisible();
    const change=adminPage.waitForResponse(r=>r.url()===graph&&(r.request().postData()||'').includes('cambiarHabilitacionMiembro'));
    await row.getByRole('button',{name:'Habilitar',exact:true}).click();expect((await (await change).json()).errors).toBeUndefined();
    await adminPage.reload();await expect(row.locator('.mat-column-habilitado')).toHaveText('Habilitado');
    const emission=adminPage.waitForResponse(r=>r.url().endsWith(`/miembros/${memberId}/qr`)&&r.request().method()==='POST');await row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true}).click();
    const issued=await emission;expect(issued.status()).toBe(201);qr=(await issued.json()).qrCode;png=(await adminPage.getByTestId('member-qr-image').getAttribute('src'))!;
    const list=page.waitForRequest(r=>r.url()===graph&&(r.postData()||'').includes('ObtenerMiembros'));await login(page,'/administracion','operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD');bearer=(await list).headers()['authorization'];
    await expect(page.locator(`tr[data-member-id="${memberId}"]`)).toBeVisible();await expect(page.getByRole('button',{name:/^(Habilitar|Deshabilitar)$/})).toHaveCount(0);
    const denied=await fetch(graph,{method:'POST',headers:{'Content-Type':'application/json',Authorization:bearer!},body:JSON.stringify({query:mutation,variables:{id:memberId,habilitado:false}})});
    const rejection=await denied.json();expect(rejection.errors?.length).toBeGreaterThan(0);expect((await graphql('query($id:ID!){miembro(id:$id){habilitado}}',{id:memberId})).miembro.habilitado).toBe(true);
    report.administration={persisted:true,operator_denied:true};console.log('1 Administración: '+graph+' · cambiarHabilitacionMiembro; persistencia y rechazo OPERADOR verificados.');
    const nav=page.locator('#shell-header');await nav.getByRole('link',{name:'Analítica',exact:true}).click();
    const count=page.getByTestId('occupancy-count');await expect(count).toHaveText(String(beforeAnalytics.occupancy));
    await expect(page.getByTestId('patterns-count')).toContainText(/\d+/);
    const initialMetrics=await fetch('http://localhost:9000/api/analitica/patrones-visitas',{headers:{Authorization:bearer!}}).then(r=>r.json());
    await nav.getByRole('link',{name:'Accesos',exact:true}).click();await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    await operator.setOffline(true);
    async function frame(bad:boolean){await page.evaluate(async({src,bad})=>{await (window as any).__defenseFrame(src,bad);},{src:png!,bad});}
    await frame(true);await page.getByRole('button',{name:'Activar camara',exact:true}).click();await expect(page.getByTestId('quality-guide')).toHaveAttribute('data-quality','no_apta');
    expect((await queue(page)).length).toBe(0);await page.getByRole('button',{name:'Detener camara',exact:true}).click();
    await frame(false);await page.getByRole('button',{name:'Activar camara',exact:true}).click();await expect(page.getByTestId('quality-guide')).toHaveAttribute('data-quality','apta');
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);const pending=(await queue(page))[0];operationIds.add(pending.operationId);
    expect(mongo('own').visits).toHaveLength(0);await page.reload();await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);expect((await queue(page))[0].operationId).toBe(pending.operationId);
    await frame(true);await page.getByRole('button',{name:'Activar camara',exact:true}).click();await expect(page.getByTestId('quality-guide')).toHaveAttribute('data-quality','no_apta');await page.getByRole('button',{name:'Detener camara',exact:true}).click();
    let lost=false;
    await page.route('**/api/accesos/accesos/ingreso',async route=>{expect(route.request().postDataJSON().operationId).toBe(pending.operationId);const response=await route.fetch();expect(response.status()).toBe(201);visitId=(await response.json()).id;lost=true;await operator.setOffline(true);await route.abort('failed');});
    await operator.setOffline(false);await expect.poll(()=>lost).toBe(true);await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);expect(mongo('own').visits).toHaveLength(1);
    await page.unroute('**/api/accesos/accesos/ingreso');await page.reload();await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);await operator.setOffline(false);
    await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(1);expect((await queue(page))[0].visitId).toBe(visitId);
    const replay=await fetch('http://localhost:9000/api/accesos/accesos/ingreso',{method:'POST',headers:{'Content-Type':'application/json',Authorization:bearer!},body:JSON.stringify({qrCode:qr,operationId:pending.operationId})});expect(replay.status).toBe(201);expect((await replay.json()).id).toBe(visitId);
    let state=mongo('own');expect(state.visits).toHaveLength(1);expect(state.visits[0].events).toHaveLength(1);expect(state.receipts).toBe(1);
    await nav.getByRole('link',{name:'Analítica',exact:true}).click();await expect(count).toHaveText(String(beforeAnalytics.occupancy+1));
    await nav.getByRole('link',{name:'Accesos',exact:true}).click();await frame(false);await page.getByRole('radio',{name:'Egreso',exact:true}).check();
    const departure=page.waitForResponse(r=>r.url().endsWith('/accesos/egreso')&&r.request().method()==='POST');await page.getByRole('button',{name:'Activar camara',exact:true}).click();
    const closed=await departure;expect(closed.status()).toBe(200);const body=await closed.json();expect(body.id).toBe(visitId);expect(body.abierta).toBe(false);await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(2);
    state=mongo('own');expect(state.visits).toHaveLength(1);expect(state.visits[0].open).toBe(false);expect(state.visits[0].events).toHaveLength(2);expect(state.receipts).toBe(2);
    report.access={cnn_clean:'apta',cnn_degraded:'no_apta',cnn_offline_reload:true,pending_persisted:true,lost_response_retried:true,entry_replay_same_visit:true,visits:1,movements:2,exit_closed_same_visit:true};
    console.log('2 Accesos: cámara simulada, CNN apta/degradada offline; Pendiente tras recarga; respuesta perdida y replay: una visita, ingreso y egreso de la misma visita.');
    await expect.poll(()=>analytics({action:'source',visitId}).target_events).toBe(2);
    const source=analytics({action:'source',visitId});expect(source.target_rows).toBe(1);expect(source.metrics.visitas_validas).toBe(initialMetrics.visitas_validas+1);
    await nav.getByRole('link',{name:'Analítica',exact:true}).click();await expect(count).toHaveText(String(beforeAnalytics.occupancy));
    await expect(page.getByTestId('patterns-count')).toHaveText('Visitas válidas: '+source.metrics.visitas_validas);
    if(source.metrics.estado==='listo')await expect(page.getByTestId('pattern-group')).toHaveCount(source.metrics.k);else await expect(page.getByTestId('patterns-insufficient')).toBeVisible();
    report.analytics={valid_before:initialMetrics.visitas_validas,valid_with_fixture:source.metrics.visitas_validas,target_rows:source.target_rows,k_before:initialMetrics.k,k_with_fixture:source.metrics.k,silhouette:source.metrics.silhouette,occupancy_before:beforeAnalytics.occupancy,occupancy_after:beforeAnalytics.occupancy};completed=true;
    console.log('3 Analítica: la fuente real de K-Means incluye exactamente una fila de la visita temporal; Vue actualizado y ocupación inicial restaurada. No se exige cambiar K.');
  }finally{
    await operator.setOffline(false);await operator.close();await admin.close();
    if(memberId){
      let own=mongo('own');
      if(own.visits.some((v:any)=>v.open)&&qr){await fetch('http://localhost:3001/accesos/egreso',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await token('operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD')},body:JSON.stringify({qrCode:qr})});}
      await expect.poll(()=>mongo('own').visits.every((v:any)=>!v.open&&v.events.every((e:any)=>e.sent))).toBe(true);
      own=mongo('own');
      for(const visit of own.visits){
        await expect.poll(()=>analytics({action:'source',visitId:visit.id}).target_events).toBe(2);
        await expect.poll(()=>docker(['exec','control-accesos-rabbitmq','rabbitmqctl','list_queues','name','messages_ready','messages_unacknowledged','--quiet']).split(/\r?\n/).some(l=>l.startsWith('accesos.eventos.pendientes\t')&&/\t0\t0$/.test(l))).toBe(true);
        expect(analytics({action:'cleanup',visitId:visit.id,eventIds:visit.events.map((e:any)=>e.eventId)})).toEqual({removed_events:2,removed_visits:1});
      }
      await graphql(mutation,{id:memberId,habilitado:false});expect((await graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:memberId})).eliminarMiembro).toBe(true);
      expect(mongo('cleanup')).toEqual({visits:[],receipts:0,qr:0,sagas:0});
      expect(await graphql('{totalUsuarios miembros{id habilitado}}')).toEqual(beforeMembers);
      expect(analytics({action:'snapshot'})).toEqual(beforeAnalytics);expect(mongo('snapshot')).toEqual(beforeMongo);
      report.cleanup={temporary_data_removed:true,dynamo_history_digest_unchanged:true,mongo_history_digest_unchanged:true,members_users_restored:true};
    }
    report.completed=completed;
    fs.writeFileSync(path.join(root,'biblioteca-shell/INTEGRATED_RESULTS.json'),JSON.stringify(report,null,2));
    console.log('Limpieza: miembro, QR, SAGA, visita, recibos y eventos temporales retirados. Huellas del histórico MongoDB/DynamoDB y miembros/usuarios iguales al inicio.');
  }
});
