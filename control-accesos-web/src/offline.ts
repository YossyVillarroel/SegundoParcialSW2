export type Mode = 'ingreso' | 'egreso';
export type Operation = { sequence?: number; operationId: string; owner: string; mode: Mode;
  qrCode?: string; createdAt: string; state: 'Pendiente' | 'Confirmado' | 'Rechazado'; detail?: string; visitId?: string };
const changed = () => window.dispatchEvent(new Event('access-queue-changed'));
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('biblioteca-access', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('operations', { keyPath: 'sequence', autoIncrement: true });
      store.createIndex('operationId', 'operationId', { unique: true });
    };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
}
export async function operations(owner: string): Promise<Operation[]> {
  const connection = await db();
  try { return await new Promise((resolve, reject) => {
    const tx = connection.transaction('operations'); const req = tx.objectStore('operations').getAll();
    req.onsuccess = () => resolve((req.result as Operation[]).filter(row => row.owner === owner)); req.onerror = () => reject(req.error);
  }); } finally { connection.close(); }
}
async function save(row: Operation): Promise<void> {
  const connection = await db();
  try { await new Promise<void>((resolve, reject) => {
    const tx = connection.transaction('operations', 'readwrite'); tx.objectStore('operations').put(row);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  }); changed(); } finally { connection.close(); }
}
export async function enqueue(owner: string, mode: Mode, qrCode: string) {
  const row: Operation = { operationId: crypto.randomUUID(), owner, mode, qrCode,
    createdAt: new Date().toISOString(), state: 'Pendiente' };
  await save(row); return row.operationId;
}
export async function synchronize(owner: string, token: () => Promise<{ token: string; owner: string }>) {
  if (!navigator.onLine || !navigator.locks) return;
  await navigator.locks.request('biblioteca-access-sync', async () => {
    for (const row of (await operations(owner)).filter(row => row.state === 'Pendiente')) {
      if (!navigator.onLine) break;
      let identity;
      try { identity = await token(); } catch { break; }
      if (identity.owner !== owner) break;
      let response: Response;
      try {
        response = await fetch('/api/accesos/accesos/' + row.mode, { method: 'POST', signal: AbortSignal.timeout(10000),
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + identity.token },
          body: JSON.stringify({ qrCode: row.qrCode, operationId: row.operationId }) });
      } catch { break; }
      if (response.status === 401 || response.status >= 500 || response.status === 429 || response.status === 408) break;
      let body;
      try { body = await response.json(); } catch { break; }
      // Una respuesta incompleta tampoco confirma una lectura.
      if (response.ok && (typeof body.id !== 'string' || typeof body.abierta !== 'boolean')) break;
      row.state = response.ok ? 'Confirmado' : 'Rechazado';
      row.detail = response.ok ? (row.mode === 'ingreso' ? 'Ingreso registrado' : 'Egreso registrado')
        : response.status === 409 ? 'Conflicto de acceso: no se modifico la visita.'
        : response.status === 403 ? 'Miembro deshabilitado o permiso insuficiente.' : 'Operacion rechazada por el servidor.';
      row.visitId = response.ok ? body.id : undefined;
      delete row.qrCode;
      await save(row);
    }
  });
}
