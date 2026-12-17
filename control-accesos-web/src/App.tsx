import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { auth, ready, accessToken, sharedSession, offlineOperatorId } from './auth';
import { enqueue, operations, synchronize, type Operation } from './offline';
import './styles.css';
import { QualityGuide } from './QualityGuide';

type Mode = 'ingreso' | 'egreso';
type ScanResult = { title: string; detail: string; kind: 'success' | 'conflict' | 'error' };
function AccessPanel({ logout, expired }: { logout: () => Promise<void>; expired: () => void }) {
  const [mode, setMode] = useState<Mode>('ingreso');
  const modeRef = useRef<Mode>('ingreso');
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const scanner = useRef<Html5Qrcode | null>(null);
  const processing = useRef(false);
  const startLock = useRef(false);
  const waitLock = useRef(true);
  const owner = auth.tokenParsed?.sub ?? offlineOperatorId;
  const [queue, setQueue] = useState<Operation[]>([]);
  const [queueError, setQueueError] = useState('');
  async function syncQueue() {
    if (!owner) return;
    await synchronize(owner, async () => {
      const token = await accessToken();
      if (!auth.authenticated || !auth.hasRealmRole('OPERADOR') || !auth.tokenParsed?.sub) throw new Error();
      return { token, owner: auth.tokenParsed.sub };
    });
    const rows = await operations(owner);
    setQueue(rows);
    const last = rows.at(-1);
    if (last) setResult(last.state === 'Confirmado'
      ? { title: last.mode === 'ingreso' ? 'Ingreso registrado' : 'Egreso registrado', detail: 'Confirmado por el servidor.', kind: 'success' }
      : last.state === 'Rechazado' ? { title: 'Operacion rechazada', detail: last.detail ?? 'Rechazado por el servidor.', kind: 'error' }
      : { title: 'Pendiente', detail: 'Conservado en este dispositivo; aun no es un acceso confirmado.', kind: 'conflict' });
  }
  useEffect(() => {
    if (!sharedSession || !owner) return;
    let mounted = true;
    const refresh = () => { void operations(owner).then(rows => { if (mounted) setQueue(rows); }).catch(() => { if (mounted) setQueueError('No se pudo leer IndexedDB.'); }); };
    const sync = () => { void syncQueue().catch(() => { if (mounted) setQueueError('No se pudo actualizar la cola local.'); }); };
    refresh(); sync();
    window.addEventListener('access-queue-changed', refresh); window.addEventListener('online', sync);
    const message = (event: MessageEvent) => { if (event.data?.type === 'SYNC_ACCESS') sync(); };
    navigator.serviceWorker?.addEventListener('message', message);
    const timer = setInterval(sync, 10000);
    return () => { mounted = false; clearInterval(timer); window.removeEventListener('access-queue-changed', refresh); window.removeEventListener('online', sync); navigator.serviceWorker?.removeEventListener('message', message); };
  }, [owner]);
  modeRef.current = mode;

  async function stopCamera() {
    waitLock.current = true;
    const current = scanner.current;
    scanner.current = null;
    if (current) {
      try { await current.stop(); } catch { /* Puede estar iniciandose o ya detenida. */ }
      const video = document.querySelector<HTMLVideoElement>('#qr-reader video');
      if (video?.srcObject instanceof MediaStream) video.srcObject.getTracks().forEach(track => track.stop());
      try { current.clear(); } catch {}
    }
    setActive(false); setWaiting(false);
  }
  useEffect(() => () => { void stopCamera(); }, []);

  async function decoded(qrCode: string) {
    // El ref se bloquea sin esperar a React: dos callbacks en el mismo frame no envian dos POST.
    if (processing.current || waitLock.current) return;
    processing.current = true;
    waitLock.current = true;
    const operation = modeRef.current;
    try { scanner.current?.pause(true); } catch {}
    setBusy(true); setResult(null);
    try {
      if (!/^[A-Za-z0-9_-]{43}$/.test(qrCode)) {
        setResult({ title: 'QR no reconocido', detail: 'Escanea un QR emitido por la biblioteca.', kind: 'error' });
        return;
      }
      if (sharedSession) {
        if (!owner) { setQueueError('Inicia sesion como OPERADOR antes de preparar lecturas offline.'); return; }
        try { await enqueue(owner, operation, qrCode); }
        catch { setQueueError('No se pudo guardar en IndexedDB. La lectura no fue registrada.'); return; }
        setResult({ title: 'Pendiente', detail: 'Guardado en este dispositivo; aun no es un acceso confirmado.', kind: 'conflict' });
        await syncQueue();
        return;
      }
      let token: string;
      try { token = await accessToken(); } catch { expired(); return; }
      const response = await fetch((sharedSession ? '/api/accesos' : 'http://localhost:3001') + '/accesos/' + operation, {
        method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ qrCode })
      });
      const body = await response.json();
      if (response.status === 401) { auth.clearToken(); expired(); return; }
      if (response.ok) {
        setResult({ title: operation === 'ingreso' ? 'Ingreso registrado' : 'Egreso registrado',
          detail: 'Miembro #' + body.miembroId + (operation === 'ingreso' ? ' ? La visita esta abierta.' : ' ? La visita quedo cerrada.'), kind: 'success' });
      } else if (response.status === 409) {
        setResult({ title: 'Conflicto de acceso', detail: operation === 'ingreso'
          ? 'Ya existe una visita abierta. Sigue abierta; no se registro un egreso.'
          : 'No hay una visita abierta para cerrar.', kind: 'conflict' });
      } else {
        const detail = response.status === 404 ? 'El QR no es valido o fue reemplazado.'
          : response.status === 403 ? 'El miembro no esta habilitado o tu cuenta no tiene permiso.'
          : 'No se pudo verificar la habilitacion. La operacion no fue autorizada.';
        setResult({ title: 'Operacion rechazada', detail, kind: 'error' });
      }
    } catch {
      setResult({ title: 'Resultado sin confirmar', detail: 'No se pudo confirmar el resultado. Revisa la conexion antes de repetir.', kind: 'error' });
    } finally {
      processing.current = false; setBusy(false); setWaiting(true);
    }
  }

  async function startCamera() {
    if (startLock.current || processing.current || scanner.current) return;
    startLock.current = true; setStarting(true); setCameraError(''); setResult(null);
    try {
      const current = new Html5Qrcode('qr-reader', { verbose: false, formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE] });
      scanner.current = current;
      waitLock.current = false; setWaiting(false);
      await current.start({ facingMode: 'environment' }, { fps: 8, qrbox: { width: 250, height: 250 } },
        text => { void decoded(text); }, () => {});
      setActive(true);
    } catch {
      await stopCamera();
      setCameraError('No se pudo abrir la camara. Permite su uso en el navegador y vuelve a intentarlo.');
    } finally { startLock.current = false; setStarting(false); }
  }
  function readAgain() {
    if (processing.current || !scanner.current) return;
    setResult(null); setWaiting(false); waitLock.current = false;
    try { scanner.current.resume(); }
    catch { waitLock.current = true; setWaiting(true); }
  }
  async function leave() { await stopCamera(); await logout(); }

  return <>
    <header className="topbar"><a className="brand" href="/">B<span> / </span>BIBLIOTECA</a><div className="session"><span className="role">OPERADOR</span><button className="quiet" disabled={busy || starting} onClick={() => void leave()}>Cerrar sesion</button></div></header>
    <main className="workspace">
      {sharedSession && <section aria-label="Operaciones locales" className="offline-queue">
        <h2>Operaciones de este operador</h2>
        <p>Las lecturas Pendientes no confirman accesos. Se sincronizan en orden con la misma cuenta.</p>
        <button disabled={busy || !navigator.onLine} onClick={() => void syncQueue().catch(() => setQueueError('No se pudo sincronizar. Los pendientes se conservan.'))}>Sincronizar pendientes</button>
        {queueError && <p role="alert">{queueError}</p>}
        <ol>{queue.map(row => <li key={row.operationId} data-operation-id={row.operationId} data-state={row.state}>
          <strong>{row.mode === 'ingreso' ? 'Ingreso' : 'Egreso'} — {row.state}</strong> · {new Date(row.createdAt).toLocaleTimeString()}
          {row.detail && <span> · {row.detail}</span>}
        </li>)}</ol>
      </section>}
      <section className="intro"><p className="eyebrow">REGISTRO EN TIEMPO REAL</p><h1>Control de Accesos</h1><p>Elige la operacion y acerca el QR del miembro a la camara.</p></section>
      <div className="layout">
        <section className="scanner-card" aria-label="Escaner de acceso">
          <fieldset disabled={busy || starting} className="mode"><legend>Tipo de registro</legend>
            <label className={mode === 'ingreso' ? 'selected' : ''}><input type="radio" name="mode" value="ingreso" checked={mode === 'ingreso'} onChange={() => setMode('ingreso')} />Ingreso</label>
            <label className={mode === 'egreso' ? 'selected' : ''}><input type="radio" name="mode" value="egreso" checked={mode === 'egreso'} onChange={() => setMode('egreso')} />Egreso</label>
          </fieldset>
          <div className="camera-shell"><div id="qr-reader" />{!active && !starting && <div className="camera-placeholder"><div className="qr-symbol" aria-hidden="true">?</div><strong>Listo para escanear</strong><span>Activa la camara para leer el QR.</span></div>}</div>
          <div className="scanner-actions">
            {!active ? <button className="primary" disabled={starting} onClick={() => void startCamera()}>{starting ? 'Abriendo camara...' : 'Activar camara'}</button>
              : <><button className="primary" disabled={busy || !waiting} onClick={readAgain}>{busy ? 'Procesando lectura...' : waiting ? 'Escanear otro QR' : 'Buscando QR...'}</button><button className="secondary" disabled={busy || starting} onClick={() => void stopCamera()}>Detener camara</button></>}
          </div>
          {cameraError && <p role="alert" className="camera-error">{cameraError}</p>}
          <QualityGuide active={active} />
          <p className="privacy">El QR se usa solo para este registro. No se guardan fotos ni video.</p>
        </section>
        <aside className="side-panel">
          <section className={'result ' + (result?.kind || '')} aria-live="polite" aria-atomic="true" data-testid="scan-result">
            <span className="eyebrow">RESULTADO DE LA LECTURA</span>
            <div className="result-icon" aria-hidden="true">{busy ? '?' : result?.kind === 'success' ? '?' : result ? '!' : '?'}</div>
            <h2>{busy ? 'Procesando lectura' : result?.title || 'Esperando un QR'}</h2>
            <p>{busy ? 'Espera un momento. La lectura esta bloqueada mientras se confirma el registro.' : result?.detail || 'El resultado aparecera aqui. Cada lectura registra una sola operacion.'}</p>
          </section>
          <section className="instructions"><h2>Antes de registrar</h2><ol><li>Comprueba si corresponde ingreso o egreso.</li><li>Centra el QR y mantenlo enfocado.</li><li>Espera el resultado antes de leer otro QR.</li></ol></section>
        </aside>
      </div>
    </main><footer>Biblioteca ? Control de Accesos</footer>
  </>;
}
export function App() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [, sessionChanged] = useState(0);
  useEffect(() => {
    let mounted = true;
    ready.then(() => { if (mounted) setState('ready'); }).catch(() => { if (mounted) setState('error'); });
    if (!sharedSession) auth.onAuthLogout = () => sessionChanged(x => x + 1);
    if (!sharedSession) auth.onTokenExpired = () => { void accessToken().then(() => sessionChanged(x => x + 1)).catch(() => sessionChanged(x => x + 1)); };
    return () => { mounted = false; };
  }, []);
  const logout = async () => { await auth.logout({ redirectUri: window.location.origin + '/' }); };
  if (state === 'ready' && ((auth.authenticated && auth.hasRealmRole('OPERADOR')) || (sharedSession && offlineOperatorId)))
    return <AccessPanel logout={logout} expired={() => sessionChanged(x => x + 1)} />;
  const denied = state === 'ready' && auth.authenticated;
  return <main className="login-page"><section className="login-card"><p className="eyebrow">BIBLIOTECA</p><h1>Control de Accesos</h1><p>{state === 'loading' ? 'Comprobando sesion...' : state === 'error' ? 'No se pudo conectar con el servicio de identidad.' : denied ? 'Tu cuenta no tiene el rol OPERADOR para registrar accesos.' : 'Inicia sesion para registrar ingresos y egresos con QR.'}</p>
    {state === 'error' ? <button className="primary" onClick={() => window.location.reload()}>Volver a intentar</button>
      : state === 'ready' && (denied ? <button className="primary" onClick={() => void logout()}>Cerrar sesion</button>
      : <button className="primary" onClick={() => void auth.login({ redirectUri: window.location.origin + '/' })}>Ingresar con Keycloak</button>)}
    <a className="back-link" href="http://localhost:4200/">Ir a Gestion de Miembros</a></section></main>;
}

