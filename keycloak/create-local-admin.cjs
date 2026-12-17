// Entrada privada por stdin: nunca argumentos, variables de entorno ni archivos.
const { connectAdmin } = require('./configure-angular.cjs');

async function createLocalAccount(api, input, applicationRole) {
  if (!['ADMINISTRADOR', 'OPERADOR'].includes(applicationRole)) throw new Error('Rol no permitido.');
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  if (!username || username.length > 255 || /[\x00-\x1f]/.test(username)) throw new Error('Usuario no valido.');
  const realm = await api('');
  if (realm.registrationAllowed !== false) throw new Error('El registro publico no esta desactivado; operacion cancelada sin modificar el realm.');
  const existing = await api('/users?username=' + encodeURIComponent(username) + '&exact=true');
  if (existing.length) return { exists: true, message: 'La cuenta ya existe; no se ha modificado.' };
  const role = await api('/roles/' + applicationRole);
  if (role.name !== applicationRole || role.clientRole) throw new Error('Rol de aplicacion no disponible.');
  if (input.action === 'check') return { exists: false };
  if (input.action !== 'create' || typeof input.password !== 'string' || !input.password.length)
    throw new Error('Contrasena requerida.');
  let created;
  try {
    created = await api('/users', 'POST', { username, enabled: true, requiredActions: [],
      credentials: [{ type: 'password', value: input.password, temporary: false }] });
  } catch (error) {
    if (error.status === 409) return { exists: true, message: 'La cuenta ya existe; no se ha modificado.' };
    throw new Error('Keycloak rechazo la creacion. Revisa la politica de usuario y contrasena; no se muestran datos sensibles.');
  }
  const id = created.location?.split('/').pop();
  if (!id || !/^[a-zA-Z0-9-]+$/.test(id)) throw new Error('Cuenta creada, pero no se pudo identificar para verificarla.');
  // Solo modifica la cuenta recien creada; nunca una encontrada por nombre.
  try {
    await api('/users/' + id + '/role-mappings/realm', 'POST', [role]);
    const saved = await api('/users/' + id);
    const roles = await api('/users/' + id + '/role-mappings/realm/composite');
    const finalRealm = await api('');
    if (saved.enabled !== true || !roles.some(r => r.name === applicationRole && !r.clientRole) ||
        (applicationRole === 'OPERADOR' && roles.some(r => r.name === 'ADMINISTRADOR')) || finalRealm.registrationAllowed !== false)
      throw new Error('Verificacion incompleta.');
    return { exists: false, verified: true, message: 'Cuenta activa y rol ' + applicationRole + ' verificados.' +
      (applicationRole === 'OPERADOR' ? ' Sin rol ADMINISTRADOR.' : '') + ' Registro publico desactivado.' };
  } catch {
    // Compensacion limitada al ID devuelto por nuestra propia creacion.
    try { await api('/users/' + id, 'DELETE'); }
    catch { throw new Error('No se completo la verificacion ni se pudo retirar la cuenta recien creada. Revisar Keycloak.'); }
    throw new Error('No se completo la verificacion; se retiro solo la cuenta recien creada.');
  }
}
const createLocalAdmin = (api, input) => createLocalAccount(api, input, 'ADMINISTRADOR');
function runWorker(createAccount) {
  (async () => {
    process.stdin.setEncoding('utf8');
    let raw = '';
    for await (const chunk of process.stdin) {
      raw += chunk.toString('utf8');
      if (raw.length > 65536) throw new Error('Entrada demasiado larga.');
    }
    const input = JSON.parse(raw);
    raw = '';
    try { console.log(JSON.stringify(await createAccount(await connectAdmin(), input))); }
    finally { input.password = undefined; }
  })().catch(() => { console.log(JSON.stringify({ error: 'No se pudo completar la operacion. No se muestran credenciales ni respuestas sensibles.' })); process.exitCode = 1; });
}
module.exports = { createLocalAdmin, createLocalAccount, runWorker };
if (require.main === module) runWorker(createLocalAdmin);
