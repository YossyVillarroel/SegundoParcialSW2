import Keycloak from 'keycloak-js';
export let auth: Keycloak;
export let ready: Promise<boolean>;
export let sharedSession = false;
export let offlineOperatorId: string | undefined;
export function configureSession(shared?: Keycloak, offlineId?: string) {
  offlineOperatorId = offlineId;
  sharedSession = !!shared;
  const keycloakUrl = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://localhost:8180'
    : window.location.origin + '/auth';
  auth = shared ?? new Keycloak({ url: keycloakUrl, realm: 'biblioteca', clientId: 'biblioteca-control-accesos' });
  ready = shared ? Promise.resolve(!!shared.authenticated) : auth.init({ onLoad: 'check-sso', flow: 'standard', pkceMethod: 'S256',
    checkLoginIframe: false, responseMode: 'query', redirectUri: window.location.origin + '/' });
}
export async function accessToken() {
  if (!auth.authenticated) throw new Error('Sesion no disponible');
  try { await auth.updateToken(30); }
  catch { auth.clearToken(); throw new Error('Sesion no disponible'); }
  if (!auth.token) throw new Error('Sesion no disponible');
  return auth.token;
}
