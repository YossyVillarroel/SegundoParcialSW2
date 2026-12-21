import {registerApplication,start,navigateToUrl,triggerAppChange,addErrorHandler} from 'single-spa';
import Keycloak from 'keycloak-js';
import './style.css';

const keycloakUrl=(location.hostname==='localhost'||location.hostname==='127.0.0.1')?'http://localhost:8180':location.origin+'/auth';
const keycloak=new Keycloak({url:keycloakUrl,realm:'biblioteca',clientId:'biblioteca-shell'});

let offlineIdentity;
try {
  const saved=JSON.parse(localStorage.getItem('biblioteca.offline-operator')||'null');
  if(saved&&typeof saved.id==='string'&&saved.id.length<255)offlineIdentity=saved;
}catch{}

const originalLogout=keycloak.logout.bind(keycloak);
keycloak.logout=async options=>{
  offlineIdentity=undefined;localStorage.removeItem('biblioteca.offline-operator');
  if(!navigator.onLine){keycloak.clearToken();location.assign('/');return;}
  await originalLogout(options);
};

const host=document.getElementById('microfrontend');
const status=document.getElementById('shell-status');
const landing=document.getElementById('shell-landing');
let moduleError='';

const allowed=()=>keycloak.authenticated&&['ADMINISTRADOR','OPERADOR'].some(r=>keycloak.hasRealmRole(r));
const canAccess=()=>(allowed()&&keycloak.hasRealmRole('OPERADOR'))||!!offlineIdentity;

const session={async accessToken(){
  try{await keycloak.updateToken(30);if(!keycloak.token)throw new Error();return keycloak.token;}
  catch{keycloak.clearToken();render();await triggerAppChange();throw new Error('Sesión vencida');}
}};

function triggerLogin(targetPath){
  const dest=targetPath||(location.pathname==='/'?'/administracion':location.pathname);
  return keycloak.login({redirectUri:location.origin+dest});
}

function renderLanding(){
  if(!landing)return;
  const activeOfflineAccess=!keycloak.authenticated&&offlineIdentity&&location.pathname.startsWith('/accesos');
  if(allowed()||activeOfflineAccess){
    landing.hidden=true;
    landing.replaceChildren();
    return;
  }

  landing.hidden=false;
  landing.innerHTML=`
    <div class="landing-wrap">
      <div class="hero-card">
        <div class="hero-content">
          <span class="hero-kicker">PLATAFORMA INTELIGENTE · ARQUITECTURA DISTRIBUIDA</span>
          <h1>Sistema Unificado de Gestión Empresarial, Control de Accesos y Analítica con IA</h1>
          <p class="hero-lead">
            Portal microfrontend orquestado con <strong>single-spa</strong> e inicio de sesión único
            <strong>Keycloak OIDC (PKCE S256)</strong>. Integra operación offline-first, transacciones
            distribuidas SAGA en 3 microservicios, modelos ML locales/clustering y un sistema multi-agente MCP.
          </p>
          <div class="hero-actions">
            <button type="button" id="landing-sso-btn" class="btn-hero-primary" ${!navigator.onLine?'disabled':''}>
              Iniciar sesión unificada (SSO)
            </button>
            ${offlineIdentity?`<button type="button" id="landing-offline-btn" class="btn-hero-secondary">Continuar captura offline (Accesos)</button>`:''}
          </div>
          <div class="tech-pills">
            <span>Keycloak SSO</span>
            <span>Single-SPA</span>
            <span>GraphQL + Hexagonal</span>
            <span>2 Agentes MCP + Gemini</span>
            <span>CNN ONNX + K-Means</span>
            <span>SAGA 3-MS + Outbox</span>
            <span>n8n + Excel (.xlsx)</span>
          </div>
        </div>
        <div class="hero-stats">
          <div class="stat-tile">
            <strong>3</strong>
            <span>Microfrontends + App Móvil Flutter</span>
          </div>
          <div class="stat-tile">
            <strong>3</strong>
            <span>Microservicios · Java, NestJS y Laravel</span>
          </div>
          <div class="stat-tile">
            <strong>2</strong>
            <span>Agentes Inteligentes SGE vía MCP</span>
          </div>
          <div class="stat-tile">
            <strong>100%</strong>
            <span>Operación Offline (IndexedDB + SQLite)</span>
          </div>
        </div>
      </div>

      <div class="modules-grid">
        <article class="module-card">
          <div class="module-tag tag-angular">Angular 17 · GraphQL · MCP</div>
          <h2>Administración y Multi-Agente SGE</h2>
          <p>
            Gestión de catálogo bibliográfico, préstamos, morosidad, usuarios, emisión transaccional SAGA de
            credenciales QR y consola con <strong>2 Agentes Inteligentes</strong> (Supervisor Operativo y Gestión Bibliotecaria) con confirmación en 2 pasos.
          </p>
          <ul class="module-list">
            <li>MS1 Spring Boot + PostgreSQL 16 + Flyway</li>
            <li>11 herramientas reales en Servidor MCP</li>
            <li>Roles protegidos con RBAC (ADMINISTRADOR / OPERADOR)</li>
          </ul>
        </article>

        <article class="module-card">
          <div class="module-tag tag-react">React 19 · ONNX WASM · Offline</div>
          <h2>Control de Accesos Inteligente</h2>
          <p>
            Registro de ingresos y egresos por código QR asistido en vivo por una red neuronal convolucional
            <strong>CNN ejecutada localmente en el navegador (ONNX Runtime Web)</strong> y cola resiliente sin conexión.
          </p>
          <ul class="module-list">
            <li>MS2 NestJS Hexagonal + MongoDB Replica Set</li>
            <li>Service Worker + IndexedDB + Web Locks</li>
            <li>Sincronización FIFO idempotente (UUIDv4)</li>
          </ul>
        </article>

        <article class="module-card">
          <div class="module-tag tag-vue">Vue 3 · Scikit-Learn · n8n</div>
          <h2>Analítica, Reportes IA y Alertas</h2>
          <p>
            Monitoreo de ocupación abierta en tiempo real, descubrimiento no supervisado de patrones de asistencia con
            <strong>K-Means</strong>, reportes ejecutivos con Gemini exportables a <strong>Excel (.xlsx)</strong> y pipelines n8n.
          </p>
          <ul class="module-list">
            <li>MS3 Laravel + DynamoDB + RabbitMQ Consumer</li>
            <li>Exportación nativa a Excel (.xlsx) y CSV</li>
            <li>Reglas de aforo y alertas automatizadas con n8n</li>
          </ul>
        </article>
      </div>

      <div class="arch-banner">
        <div class="arch-item">
          <strong>Seguridad</strong>
          <span>OpenID Connect · PKCE S256 · Validación JWKS RS256</span>
        </div>
        <div class="arch-item">
          <strong>Consistencia Distribuida</strong>
          <span>Patrón SAGA (MS2 → MS1 → MS3) con compensaciones C3/C2/C1 + Transactional Outbox</span>
        </div>
        <div class="arch-item">
          <strong>App Móvil Operador</strong>
          <span>Flutter · SQLite Offline · Push Alerts · Visión IA · Biometría, GPS y Acelerómetro</span>
        </div>
      </div>
    </div>
  `;

  const ssoBtn=document.getElementById('landing-sso-btn');
  if(ssoBtn)ssoBtn.onclick=()=>triggerLogin('/administracion');
  const offBtn=document.getElementById('landing-offline-btn');
  if(offBtn)offBtn.onclick=()=>navigateToUrl('/accesos');
}

function render(){
  const header=document.getElementById('shell-header');header.replaceChildren();
  const brand=document.createElement('strong');
  brand.className='brand-title';
  brand.textContent='BIBLIOTECA';
  header.append(brand);

  for(const [path,label,show] of [['/administracion','Administración',allowed()],['/accesos','Accesos',canAccess()],['/analitica','Analítica',allowed()]]){
    if(!show)continue;
    const link=document.createElement('a');link.href=path;link.textContent=label;
    link.setAttribute('aria-current',location.pathname.startsWith(path)?'page':'false');
    link.onclick=event=>{if(!event.ctrlKey&&!event.metaKey){event.preventDefault();moduleError='';navigateToUrl(path);}};
    header.append(link);
  }

  if(keycloak.authenticated){
    const roles=['ADMINISTRADOR','OPERADOR'].filter(r=>keycloak.hasRealmRole(r));
    const userLabel=keycloak.tokenParsed?.preferred_username||'Sesión activa';
    const badge=document.createElement('span');
    badge.className='session-pill';
    badge.textContent=roles.length?`${userLabel} · ${roles.join('/')}`:userLabel;
    header.append(badge);
  }

  const button=document.createElement('button');
  button.textContent=keycloak.authenticated?'Cerrar sesión':'Ingresar con Keycloak';
  button.disabled=!navigator.onLine&&!keycloak.authenticated;
  button.onclick=()=>keycloak.authenticated?keycloak.logout({redirectUri:location.origin+'/'}):triggerLogin();
  header.append(button);

  status.textContent=moduleError||(!keycloak.authenticated&&offlineIdentity?'Sin sesion verificable: solo captura Pendiente. Conecta e inicia sesion con la misma cuenta para sincronizar.':!keycloak.authenticated?'Inicia sesión para acceder a los módulos.':!allowed()?'Tu cuenta no tiene un rol autorizado.':location.pathname.startsWith('/accesos')&&!canAccess()?'El módulo de accesos requiere OPERADOR.':'');
  renderLanding();
}

function styled(module,href){
  let link;
  return {bootstrap:module.bootstrap,mount:async props=>{
    link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);
    await new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject;});
    await module.mount(props);
  },unmount:async props=>{try{await module.unmount(props);}finally{link?.remove();host.replaceChildren();}}};
}

const props=()=>({domElement:host,keycloak,session,offlineOperatorId:offlineIdentity?.id});
registerApplication({name:'biblioteca-angular',app:async()=>{
  await import(/* @vite-ignore */ '/modules/angular/polyfills.js');
  await import(/* @vite-ignore */ '/modules/angular/main.js');
  return styled(window.bibliotecaAngular,'/modules/angular/styles.css');
},activeWhen:location=>allowed()&&location.pathname.startsWith('/administracion'),customProps:props});
registerApplication({name:'biblioteca-react',app:async()=>styled(await import(/* @vite-ignore */ '/modules/react/react.js'),'/modules/react/react.css'),
  activeWhen:location=>canAccess()&&location.pathname.startsWith('/accesos'),customProps:props});
registerApplication({name:'biblioteca-vue',app:async()=>styled(await import(/* @vite-ignore */ '/modules/vue/vue.js'),'/modules/vue/vue.css'),
  activeWhen:location=>allowed()&&location.pathname.startsWith('/analitica'),customProps:props});

addErrorHandler(()=>{moduleError='No se pudo cargar el módulo. Intenta recargar la página.';render();});
window.addEventListener('single-spa:routing-event',render);

try{
  if(navigator.onLine){
    let verified=true;
    try{await keycloak.init({onLoad:'check-sso',flow:'standard',pkceMethod:'S256',checkLoginIframe:false,responseMode:'query',redirectUri:location.origin+location.pathname});}
    catch(error){verified=false;if(!offlineIdentity)throw error;}
    if(keycloak.authenticated&&keycloak.hasRealmRole('OPERADOR')&&keycloak.tokenParsed?.sub){
      offlineIdentity={id:keycloak.tokenParsed.sub};localStorage.setItem('biblioteca.offline-operator',JSON.stringify(offlineIdentity));
    }else if(verified){offlineIdentity=undefined;localStorage.removeItem('biblioteca.offline-operator');}
  }
  keycloak.onAuthLogout=()=>{render();void triggerAppChange();};
  keycloak.onTokenExpired=()=>{void session.accessToken().catch(()=>{});};
  render();start();
  const sync=async()=>{
    if(!navigator.onLine||!keycloak.authenticated||!keycloak.hasRealmRole('OPERADOR'))return;
    try{const module=await import(/* @vite-ignore */ '/modules/react/react.js');await module.synchronize(keycloak);}catch{}
  };
  void sync();setInterval(()=>void sync(),10000);
  window.addEventListener('online',()=>{if(!keycloak.authenticated)location.reload();else{render();void sync();}});
  window.addEventListener('offline',render);
  if('serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>{status.textContent='No se pudo preparar la recarga offline. Mantén esta pestaña abierta.';});
  if(allowed()&&location.pathname==='/')navigateToUrl('/administracion');
}catch{status.textContent='No se pudo conectar con Keycloak. Recarga para reintentar.';renderLanding();}
