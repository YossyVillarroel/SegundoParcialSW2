import { test, expect, Page, BrowserContext } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import cp from 'node:child_process';
const root = path.resolve(__dirname, '../..');
function envFile(name: string): Record<string,string> {
  return Object.fromEntries(fs.readFileSync(path.join(root, name), 'utf8').split(/\r?\n/)
    .filter(l => l && !l.startsWith('#')).map(l => { const i = l.indexOf('='); return [l.slice(0,i),l.slice(i+1)]; }));
}
const secrets = envFile('.env.keycloak');
const mongoConfig = envFile('.env.control-accesos');
let memberId: string;
let adminToken: string;
let originalState: boolean;
let baseline: any;
async function graphql(query: string, variables: object = {}) {
  const response = await fetch('http://localhost:8082/graphql', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminToken }, body: JSON.stringify({ query, variables }) });
  const body = await response.json();
  expect(!body.errors && !!body.data).toBe(true);
  return body.data;
}
function visits(cleanup = false): { open: number; total: number } {
  if (!/^[1-9][0-9]*$/.test(memberId)) throw new Error('Fixture invalido');
  const script = '(async () => { const c = new Mongo("mongodb://127.0.0.1:27017"); await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD); const db = c.getDB(' + JSON.stringify(mongoConfig['ACCESS_MONGO_DATABASE']) + '); const col = db.getCollection("visitas"); ' +
    (cleanup ? 'await col.deleteMany({miembroId:' + JSON.stringify(memberId) + '}); await db.getCollection("miembro_qr").deleteOne({_id:' + JSON.stringify(memberId) + '}); ' : '') +
    'print(JSON.stringify({open:await col.countDocuments({miembroId:' + JSON.stringify(memberId) + ',abierta:true}),total:await col.countDocuments({miembroId:' + JSON.stringify(memberId) + '})})); })();';
  const r = cp.spawnSync('docker', ['exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script], { encoding:'utf8' });
  if (r.status !== 0) throw new Error('No se pudo verificar MongoDB');
  return JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1)!);
}
async function simulatedCamera(context:BrowserContext) {
  await context.addInitScript(() => {
    if (!navigator.mediaDevices) return;
    let image:HTMLImageElement|null=null;
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
    const ctx=canvas.getContext('2d')!;
    const paint=()=>{ctx.fillStyle='white';ctx.fillRect(0,0,640,480);if(image){ctx.imageSmoothingEnabled=false;ctx.drawImage(image,200,120,240,240);}};
    setInterval(paint,60);paint();
    (window as any).__setCameraQr = async (src:string) => {const next=new Image();next.src=src;await next.decode();image=next;paint();};
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>canvas.captureStream(15)});
    Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{configurable:true,value:async()=>[{deviceId:'simulated-camera',groupId:'local-test',kind:'videoinput',label:'Camara simulada',toJSON(){return {};}}]});
  });
}

let sessionUser:string,sessionPassword:string,userId:string;
let api:any;
let qrCode:string|undefined;
test.beforeAll(async()=>{
  const {connectAdmin}=require('../../keycloak/configure-angular.cjs');api=await connectAdmin();
  sessionUser='shell-prueba-'+crypto.randomUUID();sessionPassword=crypto.randomBytes(30).toString('base64url');
  await api('/users','POST',{username:sessionUser,enabled:true,emailVerified:true,firstName:'Prueba',lastName:'Temporal',email:sessionUser+'@example.invalid',requiredActions:[]});
  [userId]=(await api('/users?username='+encodeURIComponent(sessionUser)+'&exact=true')).map((u:any)=>u.id);
  await api('/users/'+userId+'/reset-password','PUT',{type:'password',value:sessionPassword,temporary:false});
  const roles=await Promise.all(['ADMINISTRADOR','OPERADOR'].map(r=>api('/roles/'+r)));
  await api('/users/'+userId+'/role-mappings/realm','POST',roles);
  const login=await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({grant_type:'password',client_id:'biblioteca-backend',username:sessionUser,password:sessionPassword})});
  adminToken=(await login.json()).access_token;expect(!!adminToken).toBe(true);
  baseline=await graphql('{totalUsuarios miembros{id habilitado}}');baseline.miembros.sort((a:any,b:any)=>Number(a.id)-Number(b.id));
  const created=await graphql('mutation($input:MiembroInput!){crearMiembroSinAuth(input:$input){id habilitado}}',{input:{nombre:'PruebaSingleSpa',apellido:'Temporal',direccion:'Fixture temporal',telefono:'0000000',email:'shell-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}});
  memberId=created.crearMiembroSinAuth.id;originalState=created.crearMiembroSinAuth.habilitado;
  await graphql('mutation($id:ID!){cambiarHabilitacionMiembro(id:$id,habilitado:true){habilitado}}',{id:memberId});
});
test.afterAll(async()=>{
  const {connectAdmin}=require('../../keycloak/configure-angular.cjs');api=await connectAdmin();
  const refreshed=await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token',{method:'POST',body:new URLSearchParams({grant_type:'password',client_id:'biblioteca-backend',username:sessionUser,password:sessionPassword})});
  adminToken=(await refreshed.json()).access_token;
  try{
    if(memberId){
      if(qrCode)await fetch('http://localhost:3001/accesos/egreso',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+adminToken},body:JSON.stringify({qrCode})});
      await graphql('mutation($id:ID!,$habilitado:Boolean!){cambiarHabilitacionMiembro(id:$id,habilitado:$habilitado){habilitado}}',{id:memberId,habilitado:originalState});
      await expect.poll(()=>{
        const script='(async()=>{const c=new Mongo("mongodb://127.0.0.1:27017");await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);print(await c.getDB('+JSON.stringify(mongoConfig['ACCESS_MONGO_DATABASE'])+').visitas.countDocuments({miembroId:'+JSON.stringify(memberId)+',outbox:{$elemMatch:{sentAt:null}}}));})();';
        const r=cp.spawnSync('docker',['exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script],{encoding:'utf8'});return r.status===0&&r.stdout.trim()==='0';
      }).toBe(true);
      visits(true);await graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:memberId});
      const after=await graphql('{totalUsuarios miembros{id habilitado}}');after.miembros.sort((a:any,b:any)=>Number(a.id)-Number(b.id));expect(after).toEqual(baseline);
    }
  }finally{if(userId)await api('/users/'+userId,'DELETE');}
});
async function loginShell(page:Page,user:string,password:string){
  await page.goto('http://localhost:9000/administracion');
  await page.getByRole('button',{name:'Ingresar con Keycloak',exact:true}).click();
  await page.locator('#username').waitFor();
  const url=new URL(page.url());expect(url.searchParams.get('client_id')).toBe('biblioteca-shell');expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  await page.locator('#username').fill(user);await page.locator('#password').fill(password);await page.locator('#kc-login').click();
  await expect(page).toHaveURL(/localhost:9000\/administracion/);
}
function atomicState() {
  const script='(async()=>{const c=new Mongo("mongodb://127.0.0.1:27017/?directConnection=true");await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);const db=c.getDB('+JSON.stringify(mongoConfig['ACCESS_MONGO_DATABASE'])+');const v=await db.visitas.find({miembroId:'+JSON.stringify(memberId)+'}).toArray();print(JSON.stringify({visits:v.length,open:v.filter(x=>x.abierta).length,events:v.reduce((n,x)=>n+(x.outbox||[]).length,0),receipts:await db.operaciones.countDocuments({"result.miembroId":'+JSON.stringify(memberId)+'})}));})();';
  const r=cp.spawnSync('docker',['exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',script],{encoding:'utf8'});
  if(r.status!==0)throw new Error('No se pudo verificar atomicidad');return JSON.parse(r.stdout.trim());
}
async function rows(page:Page):Promise<any[]> {
  return page.evaluate(()=>new Promise<any[]>((resolve,reject)=>{
    const r=indexedDB.open('biblioteca-access',1);r.onsuccess=()=>{const db=r.result;const get=db.transaction('operations').objectStore('operations').getAll();get.onsuccess=()=>{resolve(get.result);db.close();};get.onerror=()=>reject();};r.onerror=()=>reject();
  }));
}
test('offline: recarga, orden, identidad, respuesta perdida e idempotencia con Vue',async({browser})=>{
  test.setTimeout(180000);
  const context=await browser.newContext();await simulatedCamera(context);const page=await context.newPage();
  page.on('dialog',d=>d.accept());
  let png:string;
  const nav=page.locator('#shell-header');
  async function goAccess(){await nav.getByRole('link',{name:'Accesos',exact:true}).click();await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();}
  async function scan(mode:'Ingreso'|'Egreso'){
    await page.evaluate(async src=>{await (window as any).__setCameraQr(src);},png);
    await page.getByRole('radio',{name:mode,exact:true}).check();
    const activate=page.getByRole('button',{name:'Activar camara',exact:true});
    if(await activate.isVisible())await activate.click();else await page.getByRole('button',{name:'Escanear otro QR',exact:true}).click();
  }
  try{
    await loginShell(page,sessionUser,sessionPassword);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    const row=page.locator('tr[data-member-id="'+memberId+'"]');await expect(row).toBeVisible();
    const emission=page.waitForResponse(r=>r.url().endsWith('/miembros/'+memberId+'/qr')&&r.request().method()==='POST');
    await row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true}).click();qrCode=(await (await emission).json()).qrCode;
    png=(await page.getByTestId('member-qr-image').getAttribute('src'))!;
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();
    const count=page.getByTestId('occupancy-count');await expect(count).toHaveText(/^\d+$/);const baselineCount=Number(await count.textContent());
    await goAccess();await context.setOffline(true);await scan('Ingreso');
    await expect.poll(async()=>(await rows(page)).filter(r=>r.state==='Pendiente').length).toBe(1);
    expect(atomicState()).toEqual({visits:0,open:0,events:0,receipts:0});
    await page.reload();await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);
    await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();
    await context.setOffline(false);
    await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(1);
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(count).toHaveText(String(baselineCount+1));
    await goAccess();await context.setOffline(true);await scan('Egreso');
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);await page.reload();
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);await context.setOffline(false);
    await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(2);
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(count).toHaveText(String(baselineCount));
    expect(atomicState()).toEqual({visits:1,open:0,events:2,receipts:2});
    console.log('Offline ingreso/egreso: IndexedDB conserva al recargar; reconexion confirma en orden; Vue +1 y conteo inicial.');

    await goAccess();let lostId:string|undefined, committed=false;
    await page.route('**/api/accesos/accesos/ingreso',async route=>{
      lostId=route.request().postDataJSON().operationId;
      const response=await route.fetch();expect(response.status()).toBe(201);committed=true;
      await context.setOffline(true);await route.abort('failed');
    });
    await scan('Ingreso');await expect.poll(()=>committed).toBe(true);
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);
    expect(atomicState()).toEqual({visits:2,open:1,events:3,receipts:3});
    await page.unroute('**/api/accesos/accesos/ingreso');await page.reload();
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);await context.setOffline(false);
    await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(3);
    expect((await rows(page)).at(-1).operationId).toBe(lostId);
    expect(atomicState()).toEqual({visits:2,open:1,events:3,receipts:3});
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(count).toHaveText(String(baselineCount+1));
    console.log('Respuesta perdida: servidor confirma, navegador conserva Pendiente; reintento mismo ID retorna resultado previo sin visita/evento adicional.');

    await goAccess();await scan('Egreso');await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(4);
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(count).toHaveText(String(baselineCount));
    // El token real del navegador sirve para verificar replays y reutilizacion indebida.
    const tokenRequest=page.waitForRequest(r=>r.url().endsWith('/api/analitica/ocupacion'));
    await page.getByRole('button',{name:'Actualizar ocupaci\u00f3n'}).click();
    const bearer=(await tokenRequest).headers()['authorization'];
    const call=(mode:string,operationId:string,code=qrCode)=>fetch('http://localhost:3001/accesos/'+mode,{method:'POST',headers:{'Content-Type':'application/json',Authorization:bearer},body:JSON.stringify({qrCode:code,operationId})});
    const replay=await call('ingreso',lostId!);expect(replay.status).toBe(201);expect((await replay.json()).abierta).toBe(true);
    expect((await call('egreso',lostId!)).status).toBe(409);
    expect((await call('ingreso',lostId!,crypto.randomBytes(32).toString('base64url'))).status).toBe(409);
    const before=atomicState();const concurrentId=crypto.randomUUID();
    const concurrent=await Promise.all([call('ingreso',concurrentId),call('ingreso',concurrentId)]);
    expect(concurrent.map(r=>r.status)).toEqual([201,201]);
    const values=await Promise.all(concurrent.map(r=>r.json()));expect(values[0].id).toBe(values[1].id);
    const after=atomicState();expect(after.visits-before.visits).toBe(1);expect(after.events-before.events).toBe(1);expect(after.receipts-before.receipts).toBe(1);
    await call('egreso',crypto.randomUUID());
    const rejectId=crypto.randomUUID();expect((await call('egreso',rejectId)).status).toBe(409);
    const rejected=atomicState();expect((await call('egreso',rejectId)).status).toBe(409);expect(atomicState()).toEqual(rejected);
    const receiptScript='(async()=>{const c=new Mongo("mongodb://127.0.0.1:27017/?directConnection=true");await c.getDB("admin").auth(process.env.MONGO_INITDB_ROOT_USERNAME,process.env.MONGO_INITDB_ROOT_PASSWORD);const r=await c.getDB('+JSON.stringify(mongoConfig['ACCESS_MONGO_DATABASE'])+').operaciones.findOne({_id:'+JSON.stringify(rejectId)+'});print(r?.error||"missing");})();';
    const receipt=cp.spawnSync('docker',['exec','control-accesos-mongo','mongosh','--quiet','--nodb','--eval',receiptScript],{encoding:'utf8'});
    expect(receipt.stdout.trim()).toBe('NoOpenVisit');
    console.log('Replays tras egreso conservan respuesta original; datos distintos 409; solicitudes simultaneas mismo ID: una visita y un evento. Rechazos persistidos sin efectos.');

    await goAccess();await context.setOffline(true);await scan('Ingreso');
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);await scan('Egreso');
    await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(2);
    await page.reload();await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(2);
    await context.setOffline(false);await expect(page.locator('li[data-state="Confirmado"]')).toHaveCount(6);
    const ordered=(await rows(page)).slice(-2);expect(ordered.map(r=>r.mode)).toEqual(['ingreso','egreso']);expect(ordered.every(r=>r.state==='Confirmado')).toBe(true);
    await scan('Egreso');await expect(page.locator('li[data-state="Rechazado"]')).toHaveCount(1);
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(count).toHaveText(String(baselineCount));
    console.log('Dos pendientes ingreso/egreso sobreviven recarga y se confirman en orden; egreso adicional aparece Rechazado y no cambia ocupacion.');

    // Una lectura pendiente nunca se envia con otra cuenta.
    await goAccess();await context.setOffline(true);await scan('Ingreso');await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(1);
    const originalPending=(await rows(page)).filter(r=>r.state==='Pendiente');
    expect(originalPending.length).toBe(1);
    await context.route('**/api/accesos/accesos/*',route=>route.abort('failed'));
    await context.setOffline(false);
    await nav.getByRole('button',{name:'Cerrar sesi\u00f3n',exact:true}).click();
    await expect(nav.getByRole('button',{name:'Ingresar con Keycloak',exact:true})).toBeVisible();
    await loginShell(page,'operador.prueba',secrets['KEYCLOAK_TEST_OPERATOR_PASSWORD']);
    await goAccess();await expect(page.locator('li[data-state="Pendiente"]')).toHaveCount(0);
    expect((await rows(page)).filter(r=>r.state==='Pendiente').length).toBe(1);
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();
    await expect(count).toHaveText(/^\d+$/);
    const otherRequest=page.waitForRequest(r=>r.url().endsWith('/api/analitica/ocupacion'));
    await page.getByRole('button',{name:'Actualizar ocupaci\u00f3n'}).click();
    const otherBearer=(await otherRequest).headers()['authorization'];
    const foreignReplay=await fetch('http://localhost:3001/accesos/ingreso',{method:'POST',headers:{'Content-Type':'application/json',Authorization:otherBearer},body:JSON.stringify({qrCode,operationId:lostId})});
    expect(foreignReplay.status).toBe(409);
    await nav.getByRole('button',{name:'Cerrar sesi\u00f3n',exact:true}).click();
    await expect(nav.getByRole('button',{name:'Ingresar con Keycloak',exact:true})).toBeVisible();
    await loginShell(page,sessionUser,sessionPassword);await goAccess();
    expect((await rows(page)).filter(r=>r.state==='Pendiente').length).toBe(1);
    await context.unroute('**/api/accesos/accesos/*');
    await page.getByRole('button',{name:'Sincronizar pendientes',exact:true}).click();
    await expect.poll(async()=>(await rows(page)).filter(r=>r.state==='Pendiente').length).toBe(0);
    await scan('Egreso');await expect.poll(async()=>(await rows(page)).filter(r=>r.state==='Pendiente').length).toBe(0);
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(count).toHaveText(String(baselineCount));
    expect((await rows(page)).every(r=>!r.qrCode)).toBe(true);
    console.log('Cambio real de cuenta: OPERADOR distinto no ve ni sincroniza pendientes ajenos y no puede reutilizar IDs; propietario original recupera su cola.');
  }finally{await context.setOffline(false);await context.close();}
});
