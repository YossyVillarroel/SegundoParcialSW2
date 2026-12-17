import { createRoot, type Root } from 'react-dom/client';
import type Keycloak from 'keycloak-js';
import { App } from './App';
import { configureSession } from './auth';
import { synchronize as sync } from './offline';
export { assessQrImage, qualityPixels } from './quality';
let root: Root | undefined;
export async function bootstrap() {}
export async function mount(props: { domElement: HTMLElement; keycloak: Keycloak; offlineOperatorId?: string }) {
  configureSession(props.keycloak, props.offlineOperatorId);
  root = createRoot(props.domElement); root.render(<App />);
}
export async function unmount() { root?.unmount(); root = undefined; }
export async function synchronize(keycloak: Keycloak) {
  if (!keycloak.authenticated || !keycloak.hasRealmRole('OPERADOR') || !keycloak.tokenParsed?.sub) return;
  await sync(keycloak.tokenParsed.sub, async () => {
    await keycloak.updateToken(30);
    if (!keycloak.authenticated || !keycloak.token || !keycloak.tokenParsed?.sub || !keycloak.hasRealmRole('OPERADOR')) throw new Error();
    return { token: keycloak.token, owner: keycloak.tokenParsed.sub };
  });
}
