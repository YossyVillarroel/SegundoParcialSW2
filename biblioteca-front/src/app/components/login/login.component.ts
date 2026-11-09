import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { GraphqlService } from '../../services/graphql.service';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatCardModule
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  email = '';
  password = '';
  loading = false;

  constructor(
    private graphqlService: GraphqlService,
    public authService: AuthService,
    private router: Router,
    private notificationService: NotificationService
  ) {}

  login() {
    if (this.authService.keycloakMode) {
      this.loading = true;
      this.authService.login().catch(() => {
        this.loading = false;
        this.notificationService.showError('No se pudo iniciar sesion con Keycloak');
      });
      return;
    }
    if (!this.email || !this.password) {
      this.notificationService.showAlert('Por favor ingrese email y contraseña');
      return;
    }

    this.loading = true;
    this.graphqlService.login(this.email, this.password).subscribe({
      next: (result: any) => {
        const token = result.data.login.token;
        this.authService.setToken(token);
        this.router.navigate(['/dashboard']);
        this.loading = false;
      },
      error: (error) => {
        console.error('Error de login:', error);
        this.notificationService.showError('Error de login: ' + (error.message || 'Error desconocido'));
        this.loading = false;
      }
    });
  }

  registrar() {
    this.router.navigate(['/registro']);
  }
}
