import { bootstrapApplication } from '@angular/platform-browser';
import { ApplicationRef } from '@angular/core';
import { APP_BASE_HREF } from '@angular/common';
import type Keycloak from 'keycloak-js';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { SHELL_KEYCLOAK } from './app/services/shell-session';
let app: ApplicationRef | undefined;
const lifecycles = {
  bootstrap: async () => {},
  mount: async (props: { domElement: HTMLElement; keycloak: Keycloak }) => {
    props.domElement.innerHTML = '<app-root></app-root>';
    app = await bootstrapApplication(AppComponent, { providers: [...appConfig.providers,
      { provide: APP_BASE_HREF, useValue: '/administracion' },
      { provide: SHELL_KEYCLOAK, useValue: props.keycloak }
    ] });
  },
  unmount: async (props: { domElement: HTMLElement }) => { app?.destroy(); app = undefined; props.domElement.replaceChildren(); }
};
(window as any).bibliotecaAngular = lifecycles;
