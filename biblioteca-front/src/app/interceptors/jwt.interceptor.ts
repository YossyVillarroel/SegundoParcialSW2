import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { environment } from '../../environments/environment';

export const jwtInterceptor: HttpInterceptorFn = (req, next) => {
  // No enviar el token a Keycloak, KPIs ni otros destinos.
  if (req.url !== environment.graphqlUrl && !req.url.startsWith(environment.apiUrl + '/api/') &&
      !req.url.startsWith(environment.accessControlUrl + '/miembros/')) return next(req);
  const auth = inject(AuthService);
  return from(auth.getAccessToken()).pipe(switchMap(token =>
    next(token ? req.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : req)
  ));
};
