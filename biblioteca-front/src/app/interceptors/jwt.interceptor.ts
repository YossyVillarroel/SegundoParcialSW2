import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const agentBase =
    (typeof window !== 'undefined' && (window as { __BIBLIOTECA_AGENT_URL__?: string }).__BIBLIOTECA_AGENT_URL__) ||
    (isLocalHost ? ('agentApiUrl' in environment && environment.agentApiUrl ? environment.agentApiUrl : 'http://localhost:3005') : '');
  // No enviar el token a Keycloak, KPIs ni otros destinos.
  if (req.url !== environment.graphqlUrl && !req.url.startsWith(environment.apiUrl + '/api/') &&
      !req.url.startsWith(environment.accessControlUrl + '/miembros/') &&
      !req.url.startsWith(agentBase + '/api/agente/')) return next(req);
  const auth = inject(AuthService);
  return from(auth.getAccessToken()).pipe(switchMap(token =>
    next(token ? req.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : req)
  ));
};
