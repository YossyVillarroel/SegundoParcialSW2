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
test.beforeAll(async () => {
  const r = await fetch('http://localhost:8180/realms/biblioteca/protocol/openid-connect/token', { method:'POST',
    body:new URLSearchParams({grant_type:'password',client_id:'biblioteca-backend',username:'admin.prueba',password:secrets['KEYCLOAK_TEST_ADMIN_PASSWORD']}) });
  adminToken = (await r.json()).access_token;
  expect(!!adminToken).toBe(true);
  baseline = await graphql('{ totalUsuarios miembros { id habilitado } }');
  baseline.miembros.sort((a:any,b:any)=>Number(a.id)-Number(b.id));
  const created = await graphql('mutation($input:MiembroInput!) { crearMiembroSinAuth(input:$input) { id habilitado } }', {
    input:{nombre:'PruebaWebQR',apellido:'Camara',direccion:'Fixture temporal',telefono:'0000000',email:'webqr-'+crypto.randomUUID()+'@example.invalid',password:crypto.randomBytes(24).toString('base64url')}
  });
  memberId = created.crearMiembroSinAuth.id;
  originalState = created.crearMiembroSinAuth.habilitado;
  await graphql('mutation($id:ID!){ cambiarHabilitacionMiembro(id:$id,habilitado:true){habilitado} }',{id:memberId});
});
test.afterAll(async () => {
  if (memberId) {
    try { await graphql('mutation($id:ID!,$habilitado:Boolean!){cambiarHabilitacionMiembro(id:$id,habilitado:$habilitado){habilitado}}',{id:memberId,habilitado:originalState}); }
    finally {
      try { visits(true); }
      finally { await graphql('mutation($id:ID!){eliminarMiembro(id:$id)}',{id:memberId}); }
    }
    const after = await graphql('{ totalUsuarios miembros { id habilitado } }');
    after.miembros.sort((a:any,b:any)=>Number(a.id)-Number(b.id));
    expect(after).toEqual(baseline);
  }
});
async function signIn(page:Page, app:'angular'|'react', user:string, password:string) {
  await page.goto(app==='angular' ? 'http://localhost:4200/login' : 'http://localhost:4300/');
  await page.getByRole('button',{name:'Ingresar con Keycloak'}).click();
  await page.locator('#username').waitFor();
  const url = new URL(page.url());
  expect(url.searchParams.get('client_id')).toBe(app==='angular'?'biblioteca-angular':'biblioteca-control-accesos');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('response_type')).toBe('code');
  await page.locator('#username').fill(user); await page.locator('#password').fill(password); await page.locator('#kc-login').click();
  await expect(page).toHaveURL(app==='angular'?/localhost:4200\/dashboard\/miembros/:/localhost:4300\//);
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

test('Angular emite/reemplaza QR y React registra camara simulada: ingreso, conflicto y egreso',async({browser})=>{
  test.setTimeout(120000);
  const adminContext=await browser.newContext();const adminPage=await adminContext.newPage();
  const operatorContext=await browser.newContext();await simulatedCamera(operatorContext);const operatorPage=await operatorContext.newPage();
  let acceptConfirmation=true;let confirmations=0;let emissions=0;
  let releaseResponse:()=>void=()=>{};
  adminPage.on('dialog',async dialog=>{if(dialog.type()==='confirm'){confirmations++;if(!acceptConfirmation){await dialog.dismiss();return;}}await dialog.accept();});
  adminPage.on('request',r=>{if(r.method()==='POST'&&r.url()==='http://localhost:3001/miembros/'+memberId+'/qr')emissions++;});
  try {
    await signIn(adminPage,'angular','admin.prueba',secrets['KEYCLOAK_TEST_ADMIN_PASSWORD']);
    const row=adminPage.locator('tr[data-member-id="'+memberId+'"]');await expect(row).toBeVisible();
    const emit=row.getByRole('button',{name:'Emitir o reemplazar QR',exact:true});
    const firstResponse=adminPage.waitForResponse(r=>r.url()==='http://localhost:3001/miembros/'+memberId+'/qr'&&r.request().method()==='POST');
    await emit.click();const first=await firstResponse;expect(first.status()).toBe(201);
    const firstCode=(await first.json()).qrCode;
    const image=adminPage.getByTestId('member-qr-image');await expect(image).toBeVisible();
    const firstImage=(await image.getAttribute('src'))!;expect(firstImage.startsWith('data:image/png;base64,')).toBe(true);
    expect(confirmations).toBe(1);
    acceptConfirmation=false;await emit.click();await expect(emit).toBeEnabled();
    expect(emissions).toBe(1);expect((await image.getAttribute('src'))===firstImage).toBe(true);
    acceptConfirmation=true;
    const secondResponse=adminPage.waitForResponse(r=>r.url()==='http://localhost:3001/miembros/'+memberId+'/qr'&&r.request().method()==='POST');
    await emit.click();const second=await secondResponse;expect(second.status()).toBe(201);
    expect((await second.json()).qrCode!==firstCode).toBe(true);
    await expect.poll(async()=> (await image.getAttribute('src'))!==firstImage).toBe(true);
    const currentImage=(await image.getAttribute('src'))!;
    const noOperator=await adminContext.newPage();
    await noOperator.goto('http://localhost:4300/');
    await expect(noOperator.getByText('Tu cuenta no tiene el rol OPERADOR para registrar accesos.')).toBeVisible();
    await expect(noOperator.getByRole('button',{name:'Activar camara',exact:true})).toHaveCount(0);
    await noOperator.close();
    console.log('Angular: emision y reemplazo confirmados; cancelar no envia ni invalida el QR.');

    await signIn(operatorPage,'react','operador.prueba',secrets['KEYCLOAK_TEST_OPERATOR_PASSWORD']);
    await expect(operatorPage.getByRole('heading',{name:'Control de Accesos',exact:true})).toBeVisible();
    await operatorPage.reload();
    await expect(operatorPage.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();
    await operatorPage.bringToFront();
    let ingressPosts=0;let holdNextResponse=false;let held=false;
    let responseGate=Promise.resolve();
    operatorPage.on('request',r=>{if(r.method()==='POST'&&r.url()==='http://localhost:3001/accesos/ingreso')ingressPosts++;});
    await operatorPage.route('http://localhost:3001/accesos/ingreso',async route=>{
      if(route.request().method()!=='POST'){await route.continue();return;}
      const response=await route.fetch();
      if(holdNextResponse){holdNextResponse=false;held=true;await responseGate;}
      await route.fulfill({response});
    });
    await operatorPage.evaluate(async src=>{await (window as any).__setCameraQr(src);},firstImage);
    await operatorPage.getByRole('button',{name:'Activar camara',exact:true}).click();
    await expect(operatorPage.getByTestId('scan-result')).toContainText('Operacion rechazada');
    expect(visits().total).toBe(0);
    await operatorPage.evaluate(async src=>{await (window as any).__setCameraQr(src);},currentImage);
    const requestsBefore=ingressPosts;
    responseGate=new Promise<void>(resolve=>{releaseResponse=resolve;});holdNextResponse=true;
    await operatorPage.getByRole('button',{name:'Escanear otro QR',exact:true}).click();
    await expect.poll(()=>held,{message:'La camara debe decodificar el QR vigente y enviar el ingreso'}).toBe(true);
    await expect(operatorPage.getByRole('radio',{name:'Egreso',exact:true})).toBeDisabled();
    expect(ingressPosts-requestsBefore).toBe(1);
    releaseResponse();
    await expect(operatorPage.getByTestId('scan-result')).toContainText('Ingreso registrado');
    expect(ingressPosts-requestsBefore).toBe(1);expect(visits().open).toBe(1);
    await operatorPage.getByRole('button',{name:'Escanear otro QR',exact:true}).click();
    await expect(operatorPage.getByTestId('scan-result')).toContainText('Conflicto de acceso');
    await expect(operatorPage.getByTestId('scan-result')).toContainText('Sigue abierta');
    expect(visits()).toEqual({open:1,total:1});
    await operatorPage.getByRole('radio',{name:'Egreso',exact:true}).check();
    await operatorPage.getByRole('button',{name:'Escanear otro QR',exact:true}).click();
    await expect(operatorPage.getByTestId('scan-result')).toContainText('Egreso registrado');
    expect(visits()).toEqual({open:0,total:1});
    await operatorPage.getByRole('button',{name:'Cerrar sesion',exact:true}).click();
    await expect(operatorPage.getByRole('button',{name:'Ingresar con Keycloak'})).toBeVisible();
    console.log('React: lectura real de QR desde MediaStream de canvas; reemplazado rechazado, ingreso 201, repetido 409 sin cierre y egreso 200; bloqueo de lectura y logout comprobados.');
  } finally {releaseResponse();await adminContext.close();await operatorContext.close();}
});
