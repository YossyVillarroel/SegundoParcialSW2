const assert = require('node:assert/strict');
const cp = require('node:child_process');
const { postgres, snapshot, digest } = require('./db.cjs');
(async () => {
  const source = digest(snapshot('mysql'));
  const data = digest(snapshot('postgres'));
  const history = postgres('SELECT version, checksum, installed_on FROM flyway_schema_history ORDER BY installed_rank;');
  const r = cp.spawnSync('docker', ['compose', '--env-file', '.env.postgres-test', '-f', 'docker-compose.postgres-test.yml', 'restart', 'backend-postgres-test'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('No se pudo reiniciar solo el backend PostgreSQL');
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try {
      const response = await fetch('http://localhost:8082/graphql', { method: 'POST', signal: AbortSignal.timeout(2000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ totalUsuarios }' }) });
      const body = await response.json();
      if (response.ok && typeof body.data?.totalUsuarios === 'number') { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  assert(ready, 'Backend no disponible tras reinicio');
  assert.equal(postgres('SELECT version, checksum, installed_on FROM flyway_schema_history ORDER BY installed_rank;'), history, 'Historia de migraciones modificada');
  assert.equal(digest(snapshot('postgres')), data, 'Datos destino modificados al reiniciar');
  assert.equal(digest(snapshot('mysql')), source, 'Origen modificado durante la comprobacion');
  console.log('Reinicio PostgreSQL: validate correcto, V1/V2 no reaplicadas, datos e historial conservados; MySQL sin cambios.');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
