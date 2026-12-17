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
test('single-spa: Angular QR ? React ingreso ? Vue +1 ? React egreso ? Vue inicial sin otro login',async({browser})=>{
  test.setTimeout(180000);
  const context=await browser.newContext();await simulatedCamera(context);const page=await context.newPage();
  page.on('dialog',d=>d.accept());
  try{
    await loginShell(page,sessionUser,sessionPassword);
    const row=page.locator('tr[data-member-id="'+memberId+'"]');await expect(row).toBeVisible();
    const response=page.waitForResponse(r=>r.url().endsWith('/api/accesos/miembros/'+memberId+'/qr')&&r.request().method()==='POST');
    await row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true}).click();
    const emission=await response;expect(emission.status()).toBe(201);qrCode=(await emission.json()).qrCode;
    const image=page.getByTestId('member-qr-image');await expect(image).toBeVisible();const png=(await image.getAttribute('src'))!;
    let authRequests=0;page.on('request',r=>{if(r.url().includes('/protocol/openid-connect/auth'))authRequests++;});
    const marker=crypto.randomUUID();await page.evaluate(value=>{(window as any).__navigationMarker=value;},marker);
    const nav=page.locator('#shell-header');
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();
    const count=page.getByTestId('occupancy-count');await expect(count).toHaveText(/^\d+$/);const initial=Number(await count.textContent());
    await expect(page.getByTestId('occupancy-updated')).toContainText('Actualizado:');
    await nav.getByRole('link',{name:'Accesos',exact:true}).click();
    await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();
    await page.evaluate(async src=>{await (window as any).__setCameraQr(src);},png);
    await page.getByRole('button',{name:'Activar camara',exact:true}).click();
    await expect(page.getByTestId('scan-result')).toContainText('Ingreso registrado');
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();
    await expect(count).toHaveText(String(initial+1));
    await nav.getByRole('link',{name:'Accesos',exact:true}).click();
    await page.getByRole('radio',{name:'Egreso',exact:true}).check();
    await page.getByRole('button',{name:'Activar camara',exact:true}).click();
    await expect(page.getByTestId('scan-result')).toContainText('Egreso registrado');
    await nav.getByRole('link',{name:'Anal\u00edtica',exact:true}).click();
    await expect(count).toHaveText(String(initial));
    await page.route('**/api/analitica/ocupacion',r=>r.fulfill({status:503,contentType:'application/json',body:'{}'}));
    await page.getByRole('button',{name:'Actualizar ocupaci\u00f3n'}).click();await expect(page.getByRole('alert')).toBeVisible();await expect(count).toHaveText(String(initial));
    await page.unroute('**/api/analitica/ocupacion');await page.getByRole('button',{name:'Actualizar ocupaci\u00f3n'}).click();await expect(page.getByRole('alert')).toHaveCount(0);
    await nav.getByRole('link',{name:'Administraci\u00f3n',exact:true}).click();await expect(row).toBeVisible();
    expect(await page.evaluate(()=>(window as any).__navigationMarker)).toBe(marker);expect(authRequests).toBe(0);
    await page.reload();await expect(row).toBeVisible();
    await nav.getByRole('button',{name:'Cerrar sesi\u00f3n',exact:true}).click();await expect(nav.getByRole('button',{name:'Ingresar con Keycloak',exact:true})).toBeVisible();await expect(row).toHaveCount(0);
    console.log('Single-spa: tres modulos reales, QR Angular, camara simulada React ingreso/egreso, Vue +1 y conteo inicial; navegacion sin recargas ni autorizacion OIDC adicional, recarga y logout correctos.');
  }finally{await context.close();}
});
test('roles en shell: OPERADOR consulta sin emitir QR; ADMINISTRADOR no registra accesos',async({browser})=>{
  for(const [user,key,operator] of [['operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD',true],['admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD',false]] as const){
    const context=await browser.newContext();const page=await context.newPage();
    try{
      await loginShell(page,user,secrets[key]);const row=page.locator('tr[data-member-id="'+memberId+'"]');await expect(row).toBeVisible();
      await expect(row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true})).toHaveCount(operator?0:1);
      await expect(row.getByRole('button',{name:'Deshabilitar',exact:true})).toHaveCount(operator?0:1);
      await expect(page.locator('#shell-header').getByRole('link',{name:'Accesos',exact:true})).toHaveCount(operator?1:0);
      if(!operator){await page.goto('http://localhost:9000/accesos');await expect(page.locator('#shell-status')).toContainText('requiere OPERADOR');await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toHaveCount(0);}
      await page.locator('#shell-header').getByRole('link',{name:'Anal\u00edtica',exact:true}).click();await expect(page.getByTestId('occupancy-count')).toHaveText(/^\d+$/);
    }finally{await context.close();}
  }
  console.log('Permisos ADMINISTRADOR/OPERADOR conservados entre Angular, React y Vue.');
});

test('GraphQL en portal: destino PostgreSQL, habilitacion persistente y rechazo de OPERADOR', async({browser})=>{
  const mutation='mutation($id:ID!,$habilitado:Boolean!){cambiarHabilitacionMiembro(id:$id,habilitado:$habilitado){id habilitado}}';
  for(const [user,key,admin] of [['admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD',true],['operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD',false]] as const){
    const context=await browser.newContext();const page=await context.newPage();
    try{
      const read=page.waitForRequest(r=>r.url()==='http://localhost:9000/api/gestion/graphql'&&(r.postData()||'').includes('ObtenerMiembros'));
      await loginShell(page,user,secrets[key]);
      const bearer=(await read).headers()['authorization'];expect(bearer?.startsWith('Bearer ')).toBe(true);
      const row=page.locator('tr[data-member-id="'+memberId+'"]');await expect(row).toBeVisible();
      if(admin){
        page.on('dialog',d=>d.accept());
        try{
          const response=page.waitForResponse(r=>r.url()==='http://localhost:9000/api/gestion/graphql'&&(r.request().postData()||'').includes('cambiarHabilitacionMiembro'));
          await row.getByRole('button',{name:'Deshabilitar',exact:true}).click();
          expect((await (await response).json()).errors).toBeUndefined();
          await page.reload();await expect(row.locator('.mat-column-habilitado')).toHaveText('Deshabilitado');
          const direct=await graphql('query($id:ID!){miembro(id:$id){habilitado}}',{id:memberId});expect(direct.miembro.habilitado).toBe(false);
        }finally{await graphql(mutation,{id:memberId,habilitado:true});}
        await page.reload();await expect(row.locator('.mat-column-habilitado')).toHaveText('Habilitado');
      }else{
        await expect(row.getByRole('button',{name:/^(Habilitar|Deshabilitar)$/})).toHaveCount(0);
        for(const endpoint of ['http://localhost:9000/api/gestion/graphql','http://localhost:8082/graphql']){
          const denied=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:bearer},body:JSON.stringify({query:mutation,variables:{id:memberId,habilitado:false}})});
          expect((await denied.json()).errors?.length).toBeGreaterThan(0);
          expect((await graphql('query($id:ID!){miembro(id:$id){habilitado}}',{id:memberId})).miembro.habilitado).toBe(true);
        }
      }
    }finally{await context.close();}
  }
  console.log('Portal GraphQL: proxy /api/gestion/graphql al PostgreSQL de 8082; ADMIN cambia, persiste y restaura; OPERADOR rechazado por proxy y puerto directo sin modificar estado.');
});
