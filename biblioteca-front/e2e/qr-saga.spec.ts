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
test('Angular recupera el mismo sagaId tras perder respuesta y recargar',async({browser})=>{
  const context=await browser.newContext();const page=await context.newPage();page.on('dialog',dialog=>dialog.accept());
  try{
    await loginShell(page,sessionUser,sessionPassword);
    const row=page.locator('tr[data-member-id="'+memberId+'"]');await expect(row).toBeVisible();
    const button=row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true});
    const endpoint='**/api/accesos/miembros/'+memberId+'/qr';
    const first=page.waitForResponse(r=>r.url().endsWith('/miembros/'+memberId+'/qr')&&r.request().method()==='POST');
    await button.click();expect((await first).status()).toBe(201);
    await expect(page.getByTestId('member-qr-image')).toBeVisible();
    let sagaId='',committedCode='',committed=false;
    await page.route(endpoint,async route=>{
      sagaId=route.request().postDataJSON().sagaId;
      const response=await route.fetch();expect(response.status()).toBe(201);
      const result=await response.json();expect(result.estado).toBe('COMPLETED');committedCode=result.qrCode;qrCode=committedCode;
      committed=true;await route.abort('failed');
    });
    await button.click();await expect.poll(()=>committed).toBe(true);await expect(button).toBeEnabled();
    await expect(page.getByTestId('member-qr-image')).toHaveCount(0);
    const key='biblioteca.qr-saga:/api/accesos:'+memberId;
    expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(sagaId);
    await page.unroute(endpoint);await page.reload();await expect(row).toBeVisible();
    const replay=page.waitForResponse(r=>r.url().endsWith('/miembros/'+memberId+'/qr')&&r.request().method()==='POST');
    await button.click();const response=await replay;expect(response.request().postDataJSON().sagaId).toBe(sagaId);expect(response.status()).toBe(201);
    const result=await response.json();expect(result.qrCode===committedCode).toBe(true);
    await expect(page.getByTestId('member-qr-image')).toBeVisible();
    expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBeNull();
    const query="SELECT count(*) FROM qr_reemplazo_saga WHERE saga_id='"+sagaId+"' AND estado='CONFIRMED'";
    const sql=cp.spawnSync('docker',['exec','biblioteca-ge-postgres-test','sh','-c','psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$1"','sh',query],{encoding:'utf8'});
    expect(sql.status).toBe(0);expect(sql.stdout.trim()).toBe('1');
    console.log('Angular conserva sagaId ante respuesta perdida, lo reutiliza tras recarga, muestra el mismo QR solo al confirmar y mantiene un registro PostgreSQL.');
  }finally{await context.close();}
});
