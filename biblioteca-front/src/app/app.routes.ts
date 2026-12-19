import { authGuard, legacyRegistrationGuard } from './guards/auth.guard';
import { Routes } from '@angular/router';
import { LoginComponent } from './components/login/login.component';
import { RegistroComponent } from './components/registro/registro.component';
import { LibrosComponent } from './components/libros/libros.component';
import { MiembrosComponent } from './components/miembros/miembros.component';
import { UsuariosComponent } from './components/usuarios/usuarios.component';
import { PrestamosComponent } from './components/prestamos/prestamos.component';
import { QrGeneratorComponent } from './components/qr-generator/qr-generator.component';
import { AgenteInteligenteComponent } from './components/agente-inteligente/agente-inteligente.component';
import { NavComponent } from './components/nav/nav.component';
import { environment } from '../environments/environment';

export const routes: Routes = [
  { path: '', redirectTo: 'shellMode' in environment && environment.shellMode ? '/dashboard/miembros' : '/login', pathMatch: 'full' },
  { path: 'login', component: LoginComponent },
  { path: 'registro', component: RegistroComponent, canActivate: [legacyRegistrationGuard] },
  {
    path: 'dashboard',
    component: NavComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      { path: '', redirectTo: 'libros', pathMatch: 'full' },
      { path: 'libros', component: LibrosComponent },
      { path: 'miembros', component: MiembrosComponent },
      { path: 'usuarios', component: UsuariosComponent },
      { path: 'prestamos', component: PrestamosComponent },
      { path: 'qr', component: QrGeneratorComponent },
      { path: 'agente', component: AgenteInteligenteComponent }
    ]
  }
];
