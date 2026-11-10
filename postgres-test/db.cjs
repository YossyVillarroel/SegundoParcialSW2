// Lecturas del origen en transaccion READ ONLY. No imprime filas ni valores sensibles.
const cp = require('node:child_process');
const crypto = require('node:crypto');
const tables = {
  usuario: { id: 'id', email: 'text', password: 'text', created_at: 'date', updated_at: 'date' },
  miembro: { id: 'id', nombre: 'text', apellido: 'text', direccion: 'text', telefono: 'text',
    fecha_registro: 'date', habilitado: 'bool', usuario_id: 'id', created_at: 'date', updated_at: 'date' },
  libro: { id: 'id', titulo: 'text', autor: 'text', categoria: 'text', disponible: 'bool', created_at: 'date', updated_at: 'date' },
  prestamo: { id: 'id', fecha_prestamo: 'date', fecha_devolucion_esperada: 'date', fecha_devolucion_real: 'date',
    estado: 'bool', multa: 'number', libro_id: 'id', miembro_id: 'id', created_at: 'date', updated_at: 'date' },
  acceso_biblioteca: { id: 'id', fecha_entrada: 'date', fecha_salida: 'date', metodo_acceso: 'text', codigo_qr: 'text',
    estado: 'bool', miembro_id: 'id', created_at: 'date', updated_at: 'date' }
};
function run(args, input, label) {
  const r = cp.spawnSync('docker', args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(label + ' fallo; se omiten datos de diagnostico que puedan contener filas');
  return r.stdout.trim();
}
function mysql(sql) {
  return run(['exec', '-i', 'biblioteca-mysql', 'sh', '-c',
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --default-character-set=utf8mb4 -uroot --batch --raw --skip-column-names biblioteca_db'], sql, 'Lectura MySQL');
}
function postgres(sql) {
  return run(['exec', '-i', 'biblioteca-ge-postgres-test', 'sh', '-c',
    'PGPASSWORD="$POSTGRES_PASSWORD" PGCLIENTENCODING=UTF8 exec psql -X -q -t -A -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'], sql, 'Operacion PostgreSQL');
}
function snapshot(database) {
  const mysqlMode = database === 'mysql';
  const objects = Object.entries(tables).map(([name, columns]) => {
    const pairs = Object.entries(columns).map(([column, type]) => {
      let value = column;
      if (type === 'date') value = mysqlMode
        ? "DATE_FORMAT(" + column + ", '%Y-%m-%d %H:%i:%s.%f')"
        : "to_char(" + column + ", 'YYYY-MM-DD HH24:MI:SS.US')";
      if (mysqlMode && type === 'bool') value = 'CAST(' + column + ' AS UNSIGNED)';
      return "'" + column + "', " + value;
    }).join(', ');
    const rows = mysqlMode ? 'JSON_OBJECT(' + pairs + ')' : 'json_build_object(' + pairs + ')';
    const array = mysqlMode ? 'JSON_ARRAYAGG(' + rows + ')' : 'json_agg(' + rows + ')';
    const empty = mysqlMode ? 'JSON_ARRAY()' : "'[]'::json";
    return "'" + name + "', (SELECT COALESCE(" + array + ', ' + empty + ') FROM ' + name + ')';
  }).join(', ');
  const select = 'SELECT ' + (mysqlMode ? 'JSON_OBJECT' : 'json_build_object') + '(' + objects + ');';
  const raw = mysqlMode
    ? mysql('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ; SET TRANSACTION READ ONLY; START TRANSACTION WITH CONSISTENT SNAPSHOT; ' + select + ' COMMIT;')
    : postgres('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY; ' + select + ' COMMIT;');
  let data; try { data = JSON.parse(raw); } catch { throw new Error('Snapshot de datos no valido'); }
  for (const [name, columns] of Object.entries(tables)) {
    data[name].sort((a, b) => a.id - b.id);
    data[name] = data[name].map(row => Object.fromEntries(Object.entries(columns).map(([column, type]) =>
      [column, row[column] == null ? null : type === 'bool' ? !!Number(row[column]) : row[column]])));
  }
  // MySQL normaliza el orden de claves JSON; PostgreSQL conserva el de construccion.
  return Object.fromEntries(Object.keys(tables).map(name => [name, data[name]]));
}
function digest(data) { return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex'); }
function stats(data) {
  const users = new Set(data.usuario.map(row => row.id));
  return { tablas: Object.fromEntries(Object.keys(tables).map(name => [name, data[name].length])),
    miembrosConUsuario: data.miembro.filter(row => row.usuario_id !== null).length,
    vinculosHuerfanos: data.miembro.filter(row => row.usuario_id !== null && !users.has(row.usuario_id)).length,
    habilitados: data.miembro.filter(row => row.habilitado).length,
    deshabilitados: data.miembro.filter(row => !row.habilitado).length };
}
module.exports = { tables, mysql, postgres, snapshot, digest, stats };
