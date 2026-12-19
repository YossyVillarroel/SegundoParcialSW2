import {registerApplication,start,navigateToUrl,triggerAppChange,addErrorHandler} from 'single-spa';
import Keycloak from 'keycloak-js';
import './style.css';
const keycloakUrl=(location.hostname==='localhost'||location.hostname==='127.0.0.1')?'http://localhost:8180':location.origin+'/auth';
const keycloak=new Keycloak({url:keycloakUrl,realm:'biblioteca',clientId:'biblioteca-shell'});
let offlineIdentity;
try { const saved=JSON.parse(localStorage.getItem('biblioteca.offline-operator')||'null');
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
let moduleError='';
const allowed=()=>keycloak.authenticated&&['ADMINISTRADOR','OPERADOR'].some(r=>keycloak.hasRealmRole(r));
const canAccess=()=>(allowed()&&keycloak.hasRealmRole('OPERADOR'))||!!offlineIdentity;
const session={async accessToken(){
  try{await keycloak.updateToken(30);if(!keycloak.token)throw new Error();return keycloak.token;}
  catch{keycloak.clearToken();render();await triggerAppChange();throw new Error('Sesión vencida');}
}};
function render(){
  const header=document.getElementById('shell-header');header.replaceChildren();
  const title=document.createElement('strong');title.textContent='BIBLIOTECA';header.append(title);
  for(const [path,label,show] of [['/administracion','Administración',allowed()],['/accesos','Accesos',canAccess()],['/analitica','Analítica',allowed()]]){
    if(!show)continue;
    const link=document.createElement('a');link.href=path;link.textContent=label;
    link.setAttribute('aria-current',location.pathname.startsWith(path)?'page':'false');
    link.onclick=event=>{if(!event.ctrlKey&&!event.metaKey){event.preventDefault();moduleError='';navigateToUrl(path);}};header.append(link);
  }
  const button=document.createElement('button');button.textContent=keycloak.authenticated?'Cerrar sesión':'Ingresar con Keycloak';
  button.disabled=!navigator.onLine&&!keycloak.authenticated;
  button.onclick=()=>keycloak.authenticated?keycloak.logout({redirectUri:location.origin+'/'}):keycloak.login({redirectUri:location.origin+(location.pathname==='/'?'/administracion':location.pathname)});
  header.append(button);
  status.textContent=moduleError||(!keycloak.authenticated&&offlineIdentity?'Sin sesion verificable: solo captura Pendiente. Conecta e inicia sesion con la misma cuenta para sincronizar.':!keycloak.authenticated?'Inicia sesión para acceder a los módulos.':!allowed()?'Tu cuenta no tiene un rol autorizado.':location.pathname.startsWith('/accesos')&&!canAccess()?'El módulo de accesos requiere OPERADOR.':'');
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
}catch{status.textContent='No se pudo conectar con Keycloak. Recarga para reintentar.';}
