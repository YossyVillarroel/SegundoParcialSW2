import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(__dirname,'../..');
const ml=path.join(root,'control-accesos-web/ml');
const reference=JSON.parse(fs.readFileSync(path.join(ml,'artifacts/parity.json'),'utf8'));
const metrics=JSON.parse(fs.readFileSync(path.join(ml,'metrics.json'),'utf8'));

test('CNN: Python y navegador equivalentes en todo el conjunto de prueba',async({page})=>{
  test.setTimeout(180000);
  await page.goto('http://localhost:9000/accesos');
  let pixelError=0,scoreError=0;const matrix=[[0,0],[0,0]];
  for(let offset=0;offset<reference.length;offset+=24){
    const batch=await page.evaluate(async rows=>{
      const api=await import(/* webpackIgnore: true */ '/modules/react/react.js');
      const results=[];
      for(const row of rows){
        const image=new Image();image.src='/modules/react/quality/'+row.file;await image.decode();
        const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
        const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);
        const data=ctx.getImageData(0,0,image.width,image.height);
        const pixels=api.qualityPixels(data);let max=0;
        for(let i=0;i<pixels.length;i++)max=Math.max(max,Math.abs(pixels[i]-row.pixels[i]));
        const score=await api.assessQrImage(data);
        results.push({pixelError:max,scoreError:Math.abs(score-row.probability),label:row.label,predicted:score>=.5?1:0});
      }
      return results;
    },reference.slice(offset,offset+24));
    for(const row of batch){pixelError=Math.max(pixelError,row.pixelError);scoreError=Math.max(scoreError,row.scoreError);matrix[row.label][row.predicted]++;}
  }
  expect(pixelError).toBeLessThan(1e-7);expect(scoreError).toBeLessThan(1e-5);
  expect(matrix).toEqual(metrics.confusion_matrix_true_rows_predicted_columns);
  const report={test_images:reference.length,synthetic_only:true,pixel_max_abs_error:pixelError,probability_max_abs_error:scoreError,confusion_matrix:matrix,onnx_sha256:metrics.onnx_sha256};
  fs.writeFileSync(path.join(ml,'browser-metrics.json'),JSON.stringify(report,null,2));
  console.log('Paridad real Python/Chrome: '+JSON.stringify(report));
});

test('CNN en camara simulada: apta, no apta, recarga offline y fallo no bloqueante',async({browser})=>{
  test.setTimeout(120000);
  const context=await browser.newContext();
  await context.addInitScript(()=>{
    const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;const ctx=canvas.getContext('2d')!;
    let image:HTMLImageElement|undefined;
    const paint=()=>{ctx.fillStyle='white';ctx.fillRect(0,0,640,480);if(image){ctx.imageSmoothingEnabled=false;ctx.drawImage(image,176,96,288,288);}};
    setInterval(paint,60);paint();
    (window as any).__qualityCamera=async(src:string)=>{const next=new Image();next.src=src;await next.decode();image=next;paint();};
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>canvas.captureStream(15)});
  });
  const page=await context.newPage();
  const env=Object.fromEntries(fs.readFileSync(path.join(root,'.env.keycloak'),'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
  const good=reference.find((r:any)=>r.label===1&&r.kind==='clean');
  const bad=reference.find((r:any)=>r.label===0&&r.kind==='low_light');
  async function cameraImage(file:string){await page.evaluate(async file=>{await (window as any).__qualityCamera('/modules/react/quality/'+file);},file);}
  try{
    await page.goto('http://localhost:9000/accesos');await page.locator('#shell-header').getByRole('button',{name:'Ingresar con Keycloak',exact:true}).click();
    await page.locator('#username').fill('operador.prueba');await page.locator('#password').fill(env.KEYCLOAK_TEST_OPERATOR_PASSWORD);await page.locator('#kc-login').click();
    await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
    await cameraImage(good.file);await page.getByRole('button',{name:'Activar camara',exact:true}).click();
    const guide=page.getByTestId('quality-guide');await expect(guide).toHaveAttribute('data-quality','apta');
    // The synthetic QR is unknown to Nest; classification must not grant access.
    await expect(page.getByTestId('scan-result')).toContainText('Operacion rechazada');
    await page.getByRole('button',{name:'Detener camara',exact:true}).click();await cameraImage(bad.file);
    await page.getByRole('button',{name:'Activar camara',exact:true}).click();await expect(guide).toHaveAttribute('data-quality','no_apta');
    await context.setOffline(true);await page.reload();await expect(page.getByRole('button',{name:'Activar camara',exact:true})).toBeVisible();
    await cameraImage(good.file);await page.getByRole('button',{name:'Activar camara',exact:true}).click();await expect(guide).toHaveAttribute('data-quality','apta');
    await page.getByRole('button',{name:'Detener camara',exact:true}).click();await cameraImage(bad.file);
    await page.getByRole('button',{name:'Activar camara',exact:true}).click();await expect(guide).toHaveAttribute('data-quality','no_apta');
    // Corrupt only the model in this disposable profile (also avoids a valid
    // copy in Chrome's HTTP cache). Decoder and IndexedDB must remain usable.
    await page.evaluate(async()=>{for(const name of await caches.keys()){const cache=await caches.open(name);await cache.put('/modules/react/quality/qr-quality.onnx',new Response(new Uint8Array([0,1,2]),{headers:{'Content-Type':'application/octet-stream'}}));}});
    await page.reload();await cameraImage(good.file);await page.getByRole('button',{name:'Activar camara',exact:true}).click();
    await expect(guide).toHaveAttribute('data-quality','error');await expect(page.getByTestId('scan-result')).toContainText('Pendiente');
    console.log('Camara simulada: apta/no apta online y tras recarga offline; sin CDN; fallo del modelo conserva lectura y validacion del servidor.');
  }finally{await context.setOffline(false);await context.close();}
});
