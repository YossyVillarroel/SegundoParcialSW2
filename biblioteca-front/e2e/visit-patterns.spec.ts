import {test,expect,Page} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';
const root=path.resolve(__dirname,'../..');
const secrets=Object.fromEntries(fs.readFileSync(path.join(root,'.env.keycloak'),'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
async function login(page:Page,user:string,key:string){
  await page.goto('http://localhost:9000/analitica');
  await page.locator('#shell-header').getByRole('button',{name:'Ingresar con Keycloak',exact:true}).click();
  await page.locator('#username').fill(user);await page.locator('#password').fill(secrets[key]);await page.locator('#kc-login').click();
  await expect(page.getByTestId('occupancy-count')).toHaveText(/^\d+$/);
}

test('patrones de la fuente existente: ADMINISTRADOR y OPERADOR, API protegida y ocupacion intacta',async({browser,request})=>{
  test.setTimeout(150000);
  expect((await request.get('http://localhost:8003/patrones-visitas')).status()).toBe(401);
  expect((await request.get('http://localhost:9000/api/analitica/patrones-visitas')).status()).toBe(401);
  let report:any;
  for(const [user,key] of [['admin.prueba','KEYCLOAK_TEST_ADMIN_PASSWORD'],['operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD']]){
    const context=await browser.newContext();const page=await context.newPage();
    try{
      const pending=page.waitForResponse(r=>r.url().endsWith('/api/analitica/patrones-visitas'));
      await login(page,user,key);const response=await pending;expect(response.status()).toBe(200);
      const body=await response.json();expect(['listo','datos_insuficientes']).toContain(body.estado);
      await expect(page.getByTestId('patterns-count')).toHaveText('Visitas válidas: '+body.visitas_validas);
      if(body.estado==='listo'){
        await expect(page.getByTestId('pattern-group')).toHaveCount(body.k);
        await expect(page.getByTestId('patterns-metrics')).toContainText('Silhouette: '+body.silhouette.toFixed(4));
      }else await expect(page.getByTestId('patterns-insufficient')).toBeVisible();
      const before=await page.getByTestId('occupancy-count').textContent();
      const bearer=response.request().headers()['authorization'];
      const direct=await request.get('http://localhost:8003/patrones-visitas',{headers:{Authorization:bearer}});
      expect(direct.status()).toBe(200);expect(await direct.json()).toEqual(body);
      await page.getByRole('button',{name:'Actualizar ocupación',exact:true}).click();await expect(page.getByTestId('occupancy-count')).toHaveText(before!);
      report={...body,pruebas:['ADMINISTRADOR','OPERADOR','sin sesión 401','ocupación preservada'],procedencia_historica_no_clasificada:true};
    }finally{await context.close();}
  }
  fs.writeFileSync(path.join(root,'analitica-reportes/clustering/observed-metrics.json'),JSON.stringify(report,null,2));
  console.log('Fuente existente: '+JSON.stringify({visitas_validas:report.visitas_validas,k:report.k,silhouette:report.silhouette,estado:report.estado,descartes:report.descartes}));
});

test('patrones simulados solo en memoria: grupos conocidos, insuficientes y error en Vue',async({page})=>{
  test.setTimeout(90000);
  const process=cp.spawnSync('docker',['exec','biblioteca-analytics-api','/opt/analytics/bin/python','clustering/fixtures.py'],{encoding:'utf8',timeout:30000});
  if(process.status!==0)throw new Error('No se pudo calcular el fixture simulado');
  const demo=JSON.parse(process.stdout);expect(demo.k).toBe(3);expect(demo.visitas_validas).toBe(54);expect(demo.silhouette).toBeGreaterThan(.9);
  fs.writeFileSync(path.join(root,'analitica-reportes/clustering/simulated-metrics.json'),JSON.stringify(demo,null,2));
  // These are browser-only response fixtures: no events, visits, accounts or
  // DynamoDB records are created. Context disposal removes the demo.
  let scenario='ready';
  await page.route('**/api/analitica/patrones-visitas',route=>scenario==='error'?route.fulfill({status:503,json:{error:'Simulated outage'}})
    :route.fulfill({json:scenario==='insufficient'?{...demo,estado:'datos_insuficientes',visitas_validas:0,k:null,silhouette:null,grupos:[],motivo:'Fixture sin visitas.'}:demo}));
  await login(page,'operador.prueba','KEYCLOAK_TEST_OPERATOR_PASSWORD');
  await expect(page.getByTestId('patterns-simulated')).toContainText('datos simulados');
  await expect(page.getByTestId('pattern-group')).toHaveCount(3);
  for(const day of ['Lunes','Miércoles','Sábado'])await expect(page.getByTestId('visit-patterns')).toContainText(day);
  const baseline=await page.getByTestId('occupancy-count').textContent();
  scenario='insufficient';await page.getByRole('button',{name:'Actualizar patrones',exact:true}).click();await expect(page.getByTestId('patterns-insufficient')).toBeVisible();
  scenario='error';await page.getByRole('button',{name:'Actualizar patrones',exact:true}).click();await expect(page.getByTestId('patterns-error')).toBeVisible();
  await expect(page.getByTestId('occupancy-count')).toHaveText(baseline!);
  await page.unroute('**/api/analitica/patrones-visitas');
  await page.getByRole('button',{name:'Actualizar patrones',exact:true}).click();await expect(page.getByTestId('patterns-error')).toHaveCount(0);await expect(page.getByTestId('patterns-simulated')).toHaveCount(0);
  console.log('54 visitas simuladas en memoria: K=3, silhouette='+demo.silhouette+'; Vue muestra grupos/días/horarios/medianas, insuficientes y error. Demo retirada; ninguna escritura en bases o cola.');
});
