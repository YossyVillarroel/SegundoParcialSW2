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
let aboutOpen=false;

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
          <span class="hero-kicker">SISTEMA DE BIBLIOTECA</span>
          <h1>Plataforma Inteligente de Gestión y Control de Acceso a Bibliotecas</h1>
          <p class="hero-lead">
            Gestiona usuarios y credenciales QR, controla el ingreso y aforo en tiempo real
            (incluso sin conexión) y obtén reportes ejecutivos con asistencia inteligente.
          </p>
          <div class="hero-actions">
            <button type="button" id="landing-sso-btn" class="btn-hero-primary" ${!navigator.onLine?'disabled':''}>
              Iniciar sesión
            </button>
            ${offlineIdentity?`<button type="button" id="landing-offline-btn" class="btn-hero-secondary">Continuar registro sin conexión</button>`:''}
          </div>
        </div>
      </div>

      <div class="modules-grid">
        <article class="module-card">
          <div class="module-tag tag-admin">Administración</div>
          <h2>Administración y Asistente Inteligente</h2>
          <p>
            Registro de usuarios, control de habilitaciones, emisión de credenciales QR y
            asistente virtual para consultas y configuración de alertas.
          </p>
        </article>

        <article class="module-card">
          <div class="module-tag tag-access">Control de Accesos</div>
          <h2>Control de Accesos QR</h2>
          <p>
            Registro ágil de ingresos y egresos mediante código QR, validación automática de
            habilitación y respaldo sin conexión.
          </p>
        </article>

        <article class="module-card">
          <div class="module-tag tag-analytics">Analítica y Reportes</div>
          <h2>Analítica, Reportes y Alertas</h2>
          <p>
            Monitoreo de ocupación en tiempo real, estadísticas y patrones de asistencia,
            alertas de aforo y reportes descargables en Excel y CSV.
          </p>
        </article>
      </div>

      <footer class="landing-footer">
        <span>Plataforma de Gestión y Control de Acceso a Bibliotecas</span>
        <button type="button" id="about-system-btn" class="link-about">Acerca del sistema</button>
      </footer>
    </div>

    ${aboutOpen?`
      <div class="modal-backdrop" id="about-backdrop" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <div class="modal-card">
          <div class="modal-header">
            <h2 id="about-title">Acerca del sistema · Resumen de arquitectura</h2>
            <button type="button" id="about-close-btn" class="modal-close" aria-label="Cerrar">&times;</button>
          </div>
          <div class="modal-body">
            <div class="about-grid">
              <div class="about-block">
                <strong>Microservicios (3 lenguajes y 3 BD)</strong>
                <p>MS1 Gestión Empresarial (Java 17, Spring Boot, GraphQL, PostgreSQL), MS2 Control de Accesos (NestJS, Hexagonal, MongoDB Replica Set) y MS3 Analítica y Reportes (PHP 8.3, Laravel, DynamoDB).</p>
              </div>
              <div class="about-block">
                <strong>Microfrontends y App Móvil</strong>
                <p>Orquestación single-spa con Angular (Administración), React (Control de Accesos) y Vue.js (Analítica), más aplicación móvil en Flutter con modo offline SQLite, notificaciones y sensores.</p>
              </div>
              <div class="about-block">
                <strong>Seguridad, Mensajería y SAGA</strong>
                <p>Inicio de sesión único con Keycloak (OIDC PKCE S256), RabbitMQ con Transactional Outbox y transacción distribuida SAGA en los 3 microservicios con compensaciones.</p>
              </div>
              <div class="about-block">
                <strong>IA, Agentes MCP y Automatización</strong>
                <p>Modelo CNN en ONNX local en navegador, clustering no supervisado K-Means, 2 Agentes Inteligentes conectados vía protocolo MCP + Gemini, reportes Excel (.xlsx) y pipelines automatizados en n8n.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    `:''}
  `;

  const ssoBtn=document.getElementById('landing-sso-btn');
  if(ssoBtn)ssoBtn.onclick=()=>triggerLogin('/administracion');
  const offBtn=document.getElementById('landing-offline-btn');
  if(offBtn)offBtn.onclick=()=>navigateToUrl('/accesos');
  const aboutBtn=document.getElementById('about-system-btn');
  if(aboutBtn)aboutBtn.onclick=()=>{aboutOpen=true;renderLanding();};
  const closeBtn=document.getElementById('about-close-btn');
  if(closeBtn)closeBtn.onclick=()=>{aboutOpen=false;renderLanding();};
  const backdrop=document.getElementById('about-backdrop');
  if(backdrop)backdrop.onclick=ev=>{if(ev.target===backdrop){aboutOpen=false;renderLanding();}};
}

function render(){
  const header=document.getElementById('shell-header');header.replaceChildren();
  const brand=document.createElement('strong');
  brand.className='brand-title';
  brand.textContent='BIBLIOTECA';
  header.append(brand);

  for(const [path,label,show] of [['/administracion','Administración',allowed()],['/accesos','Control de Accesos',canAccess()],['/analitica','Analítica y Reportes',allowed()]]){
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
  button.textContent=keycloak.authenticated?'Cerrar sesión':'Ingresar';
  button.disabled=!navigator.onLine&&!keycloak.authenticated;
  button.onclick=()=>keycloak.authenticated?keycloak.logout({redirectUri:location.origin+'/'}):triggerLogin();
  header.append(button);

  status.textContent=moduleError||(!keycloak.authenticated&&offlineIdentity?'Sin conexión verificable: puedes registrar accesos pendientes y sincronizar al reconectar.':!keycloak.authenticated?'':!allowed()?'Tu cuenta no tiene un rol autorizado.':location.pathname.startsWith('/accesos')&&!canAccess()?'El módulo de Control de Accesos requiere el rol de Operador.':'');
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
  if('serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>{status.textContent='No se pudo preparar la recarga sin conexión. Mantén esta pestaña abierta.';});
  if(allowed()&&location.pathname==='/')navigateToUrl('/administracion');
}catch{status.textContent='No se pudo conectar con el servicio de acceso. Recarga para reintentar.';renderLanding();}
