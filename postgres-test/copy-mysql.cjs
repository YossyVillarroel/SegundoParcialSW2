const assert = require('node:assert/strict');
const { tables, postgres, snapshot, digest, stats } = require('./db.cjs');
function value(data, type) {
  if (data == null) return 'NULL';
  if (type === 'bool') return data ? 'TRUE' : 'FALSE';
  if (type === 'id' || type === 'number') {
    if (!Number.isFinite(data) || (type === 'id' && !Number.isSafeInteger(data))) throw new Error('Valor numerico no portable');
    return String(data);
  }
  if (String(data).includes('\0')) throw new Error('Texto no portable a PostgreSQL');
  return "'" + String(data).replace(/'/g, "''") + "'";
}
try {
  const source = snapshot('mysql');
  const target = snapshot('postgres');
  if (process.argv.includes('--verify-only')) {
    assert.equal(digest(target), digest(source), 'La copia no coincide con el origen');
    assert.equal(digest(snapshot('mysql')), digest(source), 'El origen cambio durante la verificacion');
    console.log(JSON.stringify({ origen: stats(source), destino: stats(target), contenidoIdentico: true, origenSinCambios: true }));
    process.exit(0);
  }
  assert(Object.keys(tables).every(name => target[name].length === 0), 'Destino no vacio: copia cancelada sin borrar datos');
  const checks = Object.keys(tables).map(name => 'EXISTS (SELECT 1 FROM ' + name + ')').join(' OR ');
  let sql = 'BEGIN; SET LOCAL standard_conforming_strings=on; SELECT pg_advisory_xact_lock(80825433); ' +
    'DO $$ BEGIN IF ' + checks + " THEN RAISE EXCEPTION 'Destino no vacio'; END IF; END $$;\n";
  for (const [name, columns] of Object.entries(tables)) {
    if (!source[name].length) continue;
    sql += 'INSERT INTO ' + name + ' (' + Object.keys(columns).join(',') + ') VALUES\n' +
      source[name].map(row => '(' + Object.entries(columns).map(([column, type]) => value(row[column], type)).join(',') + ')').join(',\n') + ';\n';
  }
  // Se restablecen secuencias tras copiar IDs explicitos; no se cambia el origen.
  for (const name of Object.keys(tables)) sql += "SELECT setval(pg_get_serial_sequence('" + name + "','id'), COALESCE(MAX(id),1), COUNT(*)>0) FROM " + name + ';\n';
  sql += 'COMMIT;';
  postgres(sql);
  const copied = snapshot('postgres');
  assert.equal(digest(copied), digest(source), 'La copia no coincide exactamente con el snapshot');
  assert.equal(digest(snapshot('mysql')), digest(source), 'El origen cambio concurrentemente: revisar antes de continuar');
  console.log(JSON.stringify({ origen: stats(source), destino: stats(copied), contenidoIdentico: true, origenSinCambios: true }));
} catch (error) { console.error(error.message); process.exitCode = 1; }
