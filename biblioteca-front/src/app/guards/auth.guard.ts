import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.initialize();
  return await auth.getAccessToken() ? true : router.createUrlTree(['/login']);
};

export const legacyRegistrationGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.keycloakMode ? inject(Router).createUrlTree(['/login']) : true;
};
