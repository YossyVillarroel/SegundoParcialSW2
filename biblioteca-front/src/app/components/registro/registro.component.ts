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
  selector: 'app-registro',
  standalone: true,
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatCardModule
  ],
  templateUrl: './registro.component.html',
  styleUrl: './registro.component.css'
})
export class RegistroComponent {
  nombre = '';
  email = '';
  password = '';
  confirmPassword = '';
  loading = false;

  constructor(
    private graphqlService: GraphqlService,
    private authService: AuthService,
    private router: Router,
    private notificationService: NotificationService
  ) {}

  registrar() {
    if (!this.nombre || !this.email || !this.password || !this.confirmPassword) {
      this.notificationService.showAlert('Por favor complete todos los campos');
      return;
    }

    if (this.password !== this.confirmPassword) {
      this.notificationService.showAlert('Las contraseñas no coinciden');
      return;
    }

    if (this.password.length < 6) {
      this.notificationService.showAlert('La contraseña debe tener al menos 6 caracteres');
      return;
    }

    this.loading = true;
    this.graphqlService.registrar(this.email, this.password).subscribe({
      next: (result: any) => {
        const token = result.data.registrar.token;
        this.authService.setToken(token);
        this.notificationService.showSuccess('Cuenta creada exitosamente');
        this.router.navigate(['/dashboard']);
        this.loading = false;
      },
      error: (error) => {
        console.error('Error de registro:', error);
        this.notificationService.showError('Error de registro: ' + (error.message || 'Error desconocido'));
        this.loading = false;
      }
    });
  }

  volverLogin() {
    this.router.navigate(['/login']);
  }
}
