import { InjectionToken } from '@angular/core';
import type Keycloak from 'keycloak-js';
export const SHELL_KEYCLOAK = new InjectionToken<Keycloak>('SHELL_KEYCLOAK');
