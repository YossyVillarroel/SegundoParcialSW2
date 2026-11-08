import { Component, OnInit } from '@angular/core';
import { GraphqlService } from '../../services/graphql.service';
import { NotificationService } from '../../services/notification.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-usuarios',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatTableModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCardModule,
    MatIconModule
  ],
  templateUrl: './usuarios.component.html',
  styleUrl: './usuarios.component.css'
})
export class UsuariosComponent implements OnInit {
  usuarios: any[] = [];
  displayedColumns: string[] = ['id', 'email', 'createdAt', 'acciones'];

  // Formulario
  showForm = false;
  nuevoUsuario = {
    email: '',
    password: ''
  };

  constructor(
    private graphqlService: GraphqlService,
    private notificationService: NotificationService
  ) {}

  ngOnInit() {
    this.cargarUsuarios();
  }

  cargarUsuarios() {
    this.graphqlService.getUsuarios().valueChanges.subscribe({
      next: (result: any) => {
        this.usuarios = result.data.usuarios;
        console.log('Usuarios cargados:', this.usuarios.length);
      },
      error: (error) => {
        console.error('Error al cargar usuarios:', error);
        this.notificationService.showError('Error al cargar usuarios');
      }
    });
  }

  toggleForm() {
    this.showForm = !this.showForm;
    if (!this.showForm) {
      this.resetForm();
    }
  }

  crearUsuario() {
    if (!this.nuevoUsuario.email || !this.nuevoUsuario.password) {
      this.notificationService.showAlert('Por favor complete todos los campos');
      return;
    }

    this.graphqlService.crearUsuario(this.nuevoUsuario).subscribe({
      next: (result: any) => {
        // Agregar el nuevo usuario al array local inmediatamente
        if (result.data && result.data.crearUsuario) {
          this.usuarios = [...this.usuarios, result.data.crearUsuario];
        }
        this.resetForm();
        this.showForm = false;
        this.notificationService.showSuccess('Usuario creado exitosamente');
      },
      error: (error) => {
        console.error('Error al crear usuario:', error);
        this.notificationService.showError('Error al crear usuario');
      }
    });
  }

  eliminarUsuario(usuario: any) {
    if (this.notificationService.showConfirm(`¿Está seguro de que desea eliminar el usuario "${usuario.email}"?`)) {
      this.graphqlService.eliminarUsuario(usuario.id).subscribe({
        next: () => {
          // Eliminar del array local inmediatamente
          this.usuarios = this.usuarios.filter(u => u.id !== usuario.id);
          this.notificationService.showSuccess('Usuario eliminado exitosamente');
        },
        error: (error) => {
          console.error('Error al eliminar usuario:', error);
          this.notificationService.showError('Error al eliminar usuario: ' + (error.message || 'Error desconocido'));
        }
      });
    }
  }

  resetForm() {
    this.nuevoUsuario = {
      email: '',
      password: ''
    };
  }
}
