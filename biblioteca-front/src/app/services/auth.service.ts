import { Injectable, Inject, Optional, PLATFORM_ID } from '@angular/core';
import { SHELL_KEYCLOAK } from './shell-session';
import { Router } from '@angular/router';
import { isPlatformBrowser } from '@angular/common';
import type Keycloak from 'keycloak-js';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private keycloak?: Keycloak;
  private initialization?: Promise<void>;
  initializationError = '';
  readonly keycloakMode = environment.authMode === 'keycloak';

  constructor(private router: Router, @Inject(PLATFORM_ID) private platformId: Object,
    @Optional() @Inject(SHELL_KEYCLOAK) private sharedKeycloak: Keycloak | null = null) {}

  initialize(): Promise<void> {
    return this.initialization ??= this.initializeSession();
  }

  private async initializeSession(): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || !this.keycloakMode) return;
    if (this.sharedKeycloak) { this.keycloak = this.sharedKeycloak; return; }
    localStorage.removeItem('token');
    try {
      const { default: KeycloakAdapter } = await import('keycloak-js');
      this.keycloak = new KeycloakAdapter(environment.keycloak);
      this.keycloak.onAuthLogout = () => { void this.router.navigate(['/login']); };
      this.keycloak.onTokenExpired = () => { void this.getAccessToken(); };
      await this.keycloak.init({
        onLoad: 'check-sso', flow: 'standard', pkceMethod: 'S256',
        responseMode: 'query', checkLoginIframe: false,
        redirectUri: window.location.origin + window.location.pathname
      });
    } catch {
      this.keycloak?.clearToken();
      this.initializationError = 'No se pudo conectar con el servicio de inicio de sesion. Intenta recargar.';
    }
  }

  async login(): Promise<void> {
    if (!this.keycloakMode) return;
    await this.initialize();
    if (!this.keycloak || this.initializationError) throw new Error('Keycloak no disponible');
    await this.keycloak.login({ redirectUri: window.location.origin + (this.sharedKeycloak ? '/administracion/dashboard/miembros' : '/dashboard/miembros') });
  }

  setToken(token: string) {
    if (isPlatformBrowser(this.platformId) && !this.keycloakMode) localStorage.setItem('token', token);
  }

  getToken(): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    return this.keycloakMode ? this.keycloak?.token ?? null : localStorage.getItem('token');
  }

  async getAccessToken(): Promise<string | null> {
    if (!this.keycloakMode) return this.getToken();
    await this.initialize();
    if (!this.keycloak?.authenticated) return null;
    try {
      await this.keycloak.updateToken(30);
      return this.keycloak.token ?? null;
    } catch {
      this.keycloak.clearToken();
      await this.router.navigate(['/login']);
      return null;
    }
  }

  isLoggedIn(): boolean {
    return this.keycloakMode ? !!this.keycloak?.authenticated : !!this.getToken();
  }

  hasRole(role: string): boolean {
    return this.keycloakMode && !!this.keycloak?.hasRealmRole(role);
  }

  canManageMiembros(): boolean {
    return this.keycloakMode ? !!this.keycloak?.hasRealmRole('ADMINISTRADOR') : this.isLoggedIn();
  }

  async logout(): Promise<void> {
    if (isPlatformBrowser(this.platformId)) localStorage.removeItem('token');
    if (this.keycloakMode && this.keycloak) {
      await this.keycloak.logout({ redirectUri: window.location.origin + (this.sharedKeycloak ? '/' : '/login') });
      return;
    }
    await this.router.navigate(['/login']);
  }
}
