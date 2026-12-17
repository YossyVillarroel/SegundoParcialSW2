// Interactive physical-device test. Secrets and QR remain in process memory.
// The user performs every camera scan; commands never synthesize a reading.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),readline=require('node:readline');
const root=path.resolve(__dirname,'..');
const req=require('node:module').createRequire(path.join(root,'biblioteca-front/package.json'));
const {chromium}=req('@playwright/test');
const ts=req('typescript');
const source=fs.readFileSync(path.join(root,'biblioteca-front/e2e/integrated-defense.spec.ts'),'utf8').split("test('integrada:")[0];
const compiled=ts.transpileModule(source+'\nreturn {mongo,analytics,graphql,token,docker,mutation,setMember:id=>{memberId=id}};',{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const server=new Function('require','exports','__dirname',compiled)(req,{},path.join(root,'biblioteca-front/e2e'));
function env(name){return Object.fromEntries(fs.readFileSync(path.join(root,name),'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>{let i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)]}));}
const secrets=env('.env.keycloak');
const adb=path.join(process.env.LOCALAPPDATA,'Android/Sdk/platform-tools/adb.exe');
const python=path.join(process.env.LOCALAPPDATA,'Programs/Python/Python312/python.exe');
const pkg='com.example.biblio_app.debug';
const state={member:null,qr:null,browser:null,page:null,forward:null,api:null,temporaryOperator:null,operatorName:'operador.prueba',operatorPassword:secrets.KEYCLOAK_TEST_OPERATOR_PASSWORD,operatorId:null,baselineRows:null,baselineMongo:null,baselineAnalytics:null,baselineMembers:null};
const report={device:'Infinix X678B',package:pkg,camera:'fisica, manejada por el usuario',steps:{}};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function a(args,options={}){const r=cp.spawnSync(adb,['-d',...args],{encoding:'utf8',timeout:20000,...options});if(r.status!==0)throw Error('ADB no pudo completar la acción solicitada.');return r.stdout;}
function sqlRows(){
  const bytes=a(['exec-out','run-as',pkg,'cat','databases/access_queue.sqlite'],{encoding:null,maxBuffer:16*1024*1024});
  const script="import sqlite3,sys,json;db=sqlite3.connect(':memory:');db.deserialize(sys.stdin.buffer.read());db.row_factory=sqlite3.Row;print(json.dumps([dict(r) for r in db.execute('select * from access_operations order by sequence')]))";
  const r=cp.spawnSync(python,['-c',script],{input:bytes,encoding:'utf8',timeout:10000,maxBuffer:16*1024*1024});if(r.status!==0)throw Error('No se pudo leer SQLite de forma coherente; no se modificó.');return JSON.parse(r.stdout);
}
function ownRows(){return sqlRows().filter(r=>r.owner===JSON.stringify(['http://localhost:8180/realms/biblioteca',state.operatorId])&&!state.baselineRows.some(b=>b.operation_id===r.operation_id));}
function persist(){fs.writeFileSync(path.join(root,'Biblio_app/PHYSICAL_TEST_RESULTS.json'),JSON.stringify(report,null,2));}
function labels(xml){return [...xml.matchAll(/<node\b[^>]*>/g)].map(m=>{const tag=m[0];const get=k=>(tag.match(new RegExp(k+'="([^"]*)"'))||[])[1]||'';return {text:get('text')||get('content-desc'),bounds:get('bounds'),enabled:get('enabled')};}).filter(n=>n.text);}
function ui(){a(['shell','uiautomator','dump','/sdcard/biblio-physical-check.xml']);return a(['exec-out','cat','/sdcard/biblio-physical-check.xml']);}
function tap(pattern){const n=labels(ui()).find(n=>pattern.test(n.text)&&n.enabled!=='false');if(!n)throw Error('Control de pantalla no visible.');const b=n.bounds.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);if(!b)throw Error('Control sin coordenadas.');a(['shell','input','tap',String(Math.round((+b[1]+ +b[3])/2)),String(Math.round((+b[2]+ +b[4])/2))]);}
async function cdp(expression,urlPredicate){
  if(!state.forward)state.forward=Number(a(['forward','tcp:0','localabstract:chrome_devtools_remote']).trim());
  let targets;
  try{targets=await fetch('http://127.0.0.1:'+state.forward+'/json').then(r=>r.json());}
  catch{state.forward=Number(a(['forward','tcp:0','localabstract:chrome_devtools_remote']).trim());targets=await fetch('http://127.0.0.1:'+state.forward+'/json').then(r=>r.json());}
  const target=targets.find(t=>t.type==='page'&&urlPredicate(t.url));if(!target)throw Error('No se encontró la pestaña de prueba en Chrome Android.');
  return new Promise((resolve,reject)=>{const ws=new WebSocket(target.webSocketDebuggerUrl);const timer=setTimeout(()=>{ws.close();reject(Error('Chrome Android no respondió.'));},15000);ws.onopen=()=>ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));ws.onmessage=event=>{const result=JSON.parse(event.data);if(result.id===1){clearTimeout(timer);ws.close();if(result.result?.exceptionDetails)reject(Error('La comprobación de Chrome Android falló.'));else resolve(result.result?.result?.value);}};ws.onerror=()=>{clearTimeout(timer);reject(Error('No se pudo acceder a Chrome Android.'));};});
}
async function phoneHttp(port){
  const url='http://localhost:'+port+(port===8180?'/realms/biblioteca/.well-known/openid-configuration':'/health');
  a(['shell','am','start','-W','-a','android.intent.action.VIEW','-d',url,'-p','com.android.chrome']);await pause(1800);
  const expression=`(async()=>{try{const r=await fetch(${JSON.stringify(url)},{cache:'no-store',signal:AbortSignal.timeout(5000)});const b=await r.json();return {reachable:r.status===200,issuerMatches:${port}===8180?b.issuer==='http://localhost:8180/realms/biblioteca':undefined};}catch{return {reachable:false}}})()`;
  const result=await cdp(expression,u=>u===url||u==='chrome-error://chromewebdata/');
  a(['shell','am','start','-W','-n',pkg+'/com.example.biblio_app.MainActivity']);return result;
}
async function initialize(){
  state.baselineRows=sqlRows();
  state.baselineMembers=await server.graphql('{totalUsuarios miembros{id habilitado}}');
  state.baselineMongo=server.mongo('snapshot');state.baselineAnalytics=server.analytics({action:'snapshot'});
  const {connectAdmin}=require('./configure-angular.cjs');state.api=await connectAdmin();
  const users=await state.api('/users?username=operador.prueba&exact=true');if(users.length!==1)throw Error('Cuenta OPERADOR de prueba no disponible.');state.operatorId=users[0].id;
  if(state.baselineRows.some(r=>r.status==='pending'&&r.owner===JSON.stringify(['http://localhost:8180/realms/biblioteca',state.operatorId]))){
    state.operatorName='movil-fisica-'+crypto.randomUUID();state.operatorPassword=crypto.randomBytes(30).toString('base64url');
    await state.api('/users','POST',{username:state.operatorName,enabled:true,emailVerified:true,firstName:'Prueba',lastName:'Temporal',email:state.operatorName+'@example.invalid',requiredActions:[]});
    const [user]=await state.api('/users?username='+encodeURIComponent(state.operatorName)+'&exact=true');state.operatorId=user.id;state.temporaryOperator=user.id;
    await state.api('/users/'+user.id+'/reset-password','PUT',{type:'password',value:state.operatorPassword,temporary:false});await state.api('/users/'+user.id+'/role-mappings/realm','POST',[await state.api('/roles/OPERADOR')]);
  }
  const effective=await state.api('/users/'+state.operatorId+'/role-mappings/realm/composite');if(!effective.some(r=>r.name==='OPERADOR')||effective.some(r=>r.name==='ADMINISTRADOR'))throw Error('La cuenta de prueba no tiene exclusivamente OPERADOR.');
  const created=await server.graphql('mutation($input:MiembroInput!){crearMiembroSinAuth(input:$input){id habilitado}}',{input:{nombre:'PruebaMovilFisica',apellido:'Temporal',direccion:'Fixture temporal',telefono:'0000000',email:'movil-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}});
  state.member=created.crearMiembroSinAuth.id;server.setMember(state.member);
  state.browser=await chromium.launch({channel:'chrome',headless:false,args:['--start-maximized']});const context=await state.browser.newContext({viewport:null});state.page=await context.newPage();const page=state.page;
  page.on('dialog',d=>d.accept());await page.goto('http://localhost:9000/administracion');await page.locator('#shell-header').getByRole('button',{name:'Ingresar con Keycloak',exact:true}).click();await page.locator('#username').fill('admin.prueba');await page.locator('#password').fill(secrets.KEYCLOAK_TEST_ADMIN_PASSWORD);await page.locator('#kc-login').click();
  const row=page.locator(`tr[data-member-id="${state.member}"]`);await row.waitFor();await row.getByRole('button',{name:'Habilitar',exact:true}).click();await page.reload();await row.getByRole('button',{name:'Deshabilitar',exact:true}).waitFor();
  const pending=page.waitForResponse(r=>r.url().endsWith('/miembros/'+state.member+'/qr')&&r.request().method()==='POST');await row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true}).click();const response=await pending;if(response.status()!==201)throw Error('No se confirmó la emisión del QR.');state.qr=(await response.json()).qrCode;
  await page.getByTestId('member-qr-image').evaluate(img=>{img.style.width='420px';img.style.height='420px';img.style.maxWidth='80vw';});await page.bringToFront();
  report.previous={local_rows:state.baselineRows.length,pending:state.baselineRows.filter(r=>r.status==='pending').length};report.steps.administration={enabled:true,qr_issued_from_angular:true};persist();console.log(JSON.stringify({ready:true,qr_visible_on_pc:true,operator_isolated_from_previous_pending:true,previous_pending:report.previous.pending}));
}
async function loginPhone(){
  a(['shell','input','swipe','500','500','500','1800','500']);await pause(400);tap(/Iniciar.*Keycloak|Cambiar o renovar sesi/);await pause(1800);
  let filled=false;
  for(let i=0;i<8;i++){
    try{filled=await cdp(`(()=>{const u=document.querySelector('#username'),p=document.querySelector('#password'),b=document.querySelector('#kc-login');if(!u||!p||!b)return false;u.value=${JSON.stringify(state.operatorName)};u.dispatchEvent(new Event('input',{bubbles:true}));p.value=${JSON.stringify(state.operatorPassword)};p.dispatchEvent(new Event('input',{bubbles:true}));b.click();return true;})()`,u=>u.startsWith('http://localhost:8180/realms/biblioteca/'));if(filled)break;}catch{}await pause(700);
  }
  await pause(1800);const xml=ui();const active=xml.includes('Cambiar o renovar sesion');report.steps.login={active,operator_test_account:true,automatic_form_submitted:filled};persist();console.log(JSON.stringify({login_active:active,form_submitted:filled,session_error:/requiere el rol|No se pudo iniciar/.test(xml)}));
}
async function choose(action){
  a(['shell','input','swipe','500','500','500','1800','500']);await pause(300);
  const pattern=/^Elige Ingreso o Egreso$|^Ingreso$|^Egreso$/;tap(pattern);await pause(250);tap(action==='ingreso'?/^Ingreso$/:/^Egreso$/);await pause(250);tap(/^Escanear otro QR$/);console.log(JSON.stringify({scanner_requested:true,action}));
}
async function check(){
  const rows=ownRows(),own=server.mongo('own'),xml=ui();
  const safe={local:rows.map(r=>({action:r.action,status:r.status,has_visit:!!r.visit_id})),server:{visits:own.visits.length,open:own.visits.filter(v=>v.open).length,movements:own.visits.reduce((n,v)=>n+v.events.length,0),receipts:own.receipts},phone:{scanner:xml.includes('Cancelar escaneo'),pending:xml.includes('Ingreso - Pendiente'),confirmed:xml.includes('Ingreso - Confirmado'),login_active:xml.includes('Cambiar o renovar sesion')}};
  report.last_check=safe;persist();console.log(JSON.stringify(safe));
}
async function verify(name){
  const own=server.mongo('own'),rows=ownRows();
  if(name==='online-entry'){if(own.visits.length!==1||!own.visits[0].open||own.visits[0].events.length!==1||rows.filter(r=>r.status==='confirmed'&&r.action==='ingreso').length!==1)throw Error('Ingreso físico aún no confirmado una sola vez.');report.steps.online_entry={confirmed:true,visits:1,events:1};}
  else if(name==='online-exit'){if(own.visits.length!==1||own.visits[0].open||own.visits[0].events.length!==2||rows.filter(r=>r.status==='confirmed').length!==2||rows[0].visit_id!==rows[1].visit_id)throw Error('Egreso físico aún no cerró la misma visita.');report.steps.online_exit={confirmed:true,same_visit:true};}
  else if(name==='offline-pending'){const pending=rows.filter(r=>r.status==='pending');if(pending.length!==1||own.visits.length!==1)throw Error('No se comprobó Pendiente sin visita adicional.');state.pendingId=pending[0].operation_id;report.steps.offline_pending={persisted_before_restart:true,no_new_server_visit:true};}
  else if(name==='offline-reopened'){const pending=rows.filter(r=>r.status==='pending'&&r.operation_id===state.pendingId);if(pending.length!==1||own.visits.length!==1)throw Error('El pendiente no se conservó tras reapertura.');report.steps.offline_pending.persisted_after_restart=true;report.steps.offline_pending.same_operation_id=true;}
  else if(name==='offline-synced'){if(own.visits.length!==2||own.visits.filter(v=>v.open).length!==1||own.visits.reduce((n,v)=>n+v.events.length,0)!==3||rows.find(r=>r.operation_id===state.pendingId)?.status!=='confirmed')throw Error('Sincronización única todavía no confirmada.');report.steps.offline_sync={confirmed:true,second_visit_only_once:true};}
  else if(name==='final-exit'){if(own.visits.length!==2||own.visits.some(v=>v.open)||own.visits.reduce((n,v)=>n+v.events.length,0)!==4||rows.filter(r=>r.status==='confirmed').length!==4)throw Error('La segunda visita aún no quedó cerrada.');report.steps.final_exit={confirmed:true,visits:2,movements:4};}
  persist();console.log(JSON.stringify({verified:name}));
}
async function cleanup(){
  a(['reverse','tcp:3001','tcp:3001']);a(['reverse','tcp:8180','tcp:8180']);
  const own=server.mongo('own');if(own.visits.some(v=>v.open||v.events.some(e=>!e.sent)))throw Error('Cerrar visitas y esperar al Outbox antes de limpiar.');
  for(const v of own.visits){if(server.analytics({action:'source',visitId:v.id}).target_events!==2)throw Error('El consumidor aún no confirmó los dos eventos.');server.analytics({action:'cleanup',visitId:v.id,eventIds:v.events.map(e=>e.eventId)});}
  await server.graphql(server.mutation,{id:state.member,habilitado:false});await server.graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:state.member});server.mongo('cleanup');
  const historical=state.baselineRows.every(old=>{const current=sqlRows().find(r=>r.operation_id===old.operation_id);return current&&JSON.stringify(current)===JSON.stringify(old);});
  const mongoUnchanged=JSON.stringify(server.mongo('snapshot'))===JSON.stringify(state.baselineMongo),dynamoUnchanged=JSON.stringify(server.analytics({action:'snapshot'}))===JSON.stringify(state.baselineAnalytics),membersUnchanged=JSON.stringify(await server.graphql('{totalUsuarios miembros{id habilitado}}'))===JSON.stringify(state.baselineMembers);
  if(state.temporaryOperator)await state.api('/users/'+state.temporaryOperator,'DELETE');
  report.cleanup={server_fixture_removed:true,mongo_history_unchanged:mongoUnchanged,dynamo_history_unchanged:dynamoUnchanged,members_restored:membersUnchanged,previous_sqlite_rows_unchanged:historical,new_local_confirmed_rows_retained:ownRows().length};persist();
  console.log(JSON.stringify(report.cleanup));if(state.browser)await state.browser.close();if(state.forward){try{a(['forward','--remove','tcp:'+state.forward]);}catch{/* USB reconnection may already have removed this test-only forward. */}}a(['shell','rm','-f','/sdcard/biblio-physical-check.xml']);
}
const commands={init:initialize,login:loginPhone,ui:async()=>console.log(JSON.stringify({labels:labels(ui()).filter(n=>/sesion|Keycloak|Ingreso|Egreso|Escanear|Cancelar|Permitir|Allow|Mientras|While|camara|cámara/.test(n.text)).map(n=>({label:n.text.replace(/&#10;.*/s,''),bounds:n.bounds})).slice(0,20)})),check,entry:()=>choose('ingreso'),exit:()=>choose('egreso'),connectivity:async()=>{const nest=await phoneHttp(3001),keycloak=await phoneHttp(8180);report.steps.connectivity={nest,keycloak};persist();console.log(JSON.stringify({nest,keycloak}));},block:async()=>{a(['reverse','--remove','tcp:3001']);console.log(JSON.stringify({nest_reverse_removed:true}));},blocked:async()=>{const nest=await phoneHttp(3001),keycloak=await phoneHttp(8180),host=await fetch('http://localhost:3001/health').then(r=>r.status===200);if(nest.reachable||!keycloak.reachable||!host)throw Error('No se verificó el aislamiento exclusivo de NestJS.');report.steps.offline_block={device_nest_unreachable:true,keycloak_reachable:true,host_nest_healthy:true};persist();console.log(JSON.stringify(report.steps.offline_block));},restart:async()=>{a(['shell','am','force-stop',pkg]);a(['shell','am','start','-W','-n',pkg+'/com.example.biblio_app.MainActivity']);await pause(1000);console.log(JSON.stringify({reopened_without_clearing_data:true}));},restore:async()=>{a(['reverse','tcp:3001','tcp:3001']);console.log(JSON.stringify({nest_reverse_restored:true}));},sync:async()=>{tap(/^Sincronizar pendientes$/);await pause(1200);console.log(JSON.stringify({sync_requested:true}));},cancel:async()=>{tap(/^Cancelar escaneo$/);console.log(JSON.stringify({scanner_cancelled:true}));},cleanup};
let chain=Promise.resolve();readline.createInterface({input:process.stdin,terminal:false}).on('line',line=>{chain=chain.then(async()=>{const [name,arg]=line.trim().split(' ');if(name==='verify')await verify(arg);else if(commands[name])await commands[name]();else if(name==='done')process.exit(0);else console.log('Comando no reconocido.');}).catch(()=>{console.log(JSON.stringify({error:'La acción no se completó; revisar estado antes de continuar.',command:line.trim().split(' ')[0]}));});});
console.log('Control de prueba física listo. Sin lecturas de cámara simuladas.');
