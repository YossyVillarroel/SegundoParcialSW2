import { ApplicationConfig, inject, APP_INITIALIZER } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideAnimations } from '@angular/platform-browser/animations';

import { routes } from './app.routes';
import { provideClientHydration } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors, withFetch } from '@angular/common/http';
import { provideApollo } from 'apollo-angular';
import { HttpLink } from 'apollo-angular/http';
import { InMemoryCache } from '@apollo/client/core';
import { jwtInterceptor } from './interceptors/jwt.interceptor';
import { AuthService } from './services/auth.service';
import { environment } from '../environments/environment';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: APP_INITIALIZER, multi: true, deps: [AuthService],
      useFactory: (auth: AuthService) => () => auth.initialize() },
    provideRouter(routes),
    ...(environment.authMode === 'legacy' ? [provideClientHydration()] : []),
    provideAnimations(),
    provideHttpClient(
      withInterceptors([jwtInterceptor]),
      withFetch()
    ),
    provideApollo(() => {
      const httpLink = inject(HttpLink);

      return {
        link: httpLink.create({
          // Usar variable de entorno o localhost por defecto
          uri: environment.graphqlUrl || 'http://localhost:8080/graphql',
        }),
        cache: new InMemoryCache(),
        defaultOptions: {
          watchQuery: {
            errorPolicy: 'all',
          },
        },
      };
    })
  ]
};
