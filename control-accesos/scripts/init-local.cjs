const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const target = path.resolve(__dirname, '../../.env.control-accesos');
if (!fs.existsSync(target)) {
  const r = cp.spawnSync('docker', ['inspect', 'biblioteca-keycloak'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('No se pudo encontrar la red de Keycloak existente');
  const networks = Object.keys(JSON.parse(r.stdout)[0].NetworkSettings.Networks);
  if (networks.length !== 1) throw new Error('Seleccionar explicitamente la red existente');
  fs.writeFileSync(target, [
    'ACCESS_MONGO_USER=accesos_local', 'ACCESS_MONGO_PASSWORD=' + crypto.randomBytes(32).toString('hex'),
    'ACCESS_MONGO_DATABASE=control_accesos', 'ACCESS_EXISTING_NETWORK=' + networks[0], ''
  ].join('\n'), { flag: 'wx', mode: 0o600 });
}
// Añadir solo variables faltantes: no rotar credenciales ni tocar MongoDB existente.
const existing = fs.readFileSync(target, 'utf8');
const additions = [];
if (!/^ACCESS_RABBIT_USER=/m.test(existing)) additions.push('ACCESS_RABBIT_USER=accesos_productor');
if (!/^ACCESS_RABBIT_PASSWORD=/m.test(existing)) additions.push('ACCESS_RABBIT_PASSWORD=' + crypto.randomBytes(32).toString('hex'));
if (!/^QR_SAGA_SECRET=/m.test(existing)) additions.push('QR_SAGA_SECRET=' + crypto.randomBytes(32).toString('hex'));
if (additions.length) fs.appendFileSync(target, '\n' + additions.join('\n') + '\n');
console.log('Configuracion local disponible en .env.control-accesos (ignorada), sin imprimir credenciales.');
