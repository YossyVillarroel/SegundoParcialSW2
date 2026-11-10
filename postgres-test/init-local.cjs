const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const file = path.resolve(__dirname, '..', '.env.postgres-test');
if (!fs.existsSync(file)) {
  const r = cp.spawnSync('docker', ['inspect', 'biblioteca-keycloak'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('No se pudo inspeccionar la red Keycloak existente');
  const networks = Object.keys(JSON.parse(r.stdout)[0].NetworkSettings.Networks);
  if (networks.length !== 1) throw new Error('Seleccionar explicitamente la red Keycloak en .env.postgres-test');
  fs.writeFileSync(file, [
    'PGTEST_DATABASE=gestion_empresarial_test', 'PGTEST_USER=gestion_test',
    'PGTEST_PASSWORD=' + crypto.randomBytes(32).toString('base64url'),
    'PGTEST_LEGACY_JWT_SECRET=' + crypto.randomBytes(32).toString('base64'),
    'BIBLIOTECA_DOCKER_NETWORK=' + networks[0], ''
  ].join('\n'), { flag: 'wx', mode: 0o600 });
}
console.log('Configuracion local PostgreSQL disponible en .env.postgres-test; no se imprimen sus valores.');
