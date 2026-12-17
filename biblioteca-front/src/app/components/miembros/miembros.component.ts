import { AuthService } from '../../services/auth.service';
import * as QRCode from 'qrcode';
import { Subscription } from 'rxjs';
import { AccessControlService } from '../../services/access-control.service';
import { Component, OnInit, OnDestroy } from '@angular/core';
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
  selector: 'app-miembros',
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
  templateUrl: './miembros.component.html',
  styleUrl: './miembros.component.css'
})
export class MiembrosComponent implements OnInit, OnDestroy {
  miembros: any[] = [];
  qrImage = '';
  qrMemberLabel = '';
  qrLoadingId: string | null = null;
  private qrSubscription?: Subscription;
  private destroyed = false;
  displayedColumns: string[] = ['id', 'nombre', 'apellido', 'direccion', 'telefono', 'fechaRegistro', 'habilitado', 'acciones'];

  // Formulario
  showForm = false;
  editMode = false;
  miembroEditando: any = null;
  nuevoMiembro = {
    nombre: '',
    apellido: '',
    direccion: '',
    telefono: '',
    email: '',
    password: ''
  };

  constructor(
    private graphqlService: GraphqlService,
    private notificationService: NotificationService,
    public authService: AuthService,
    private accessControl: AccessControlService
  ) {}

  ngOnInit() {
    this.cargarMiembros();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.qrSubscription?.unsubscribe();
    this.closeQr();
  }

  emitirQr(miembro: any) {
    if (!this.authService.hasRole('ADMINISTRADOR') || this.qrLoadingId !== null) return;
    // Se confirma siempre: al recargar no se conoce si ya existe un QR vigente.
    if (!this.notificationService.showConfirm('Emitir o reemplazar el QR de este miembro? Si ya existe uno, dejara de funcionar.')) return;
    this.closeQr();
    this.qrLoadingId = String(miembro.id);
    this.qrSubscription = this.accessControl.issueQr(miembro.id).subscribe({
      next: async (result) => {
        try {
          if (result.estado !== 'COMPLETED' || typeof result.qrCode !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(result.qrCode)) throw new Error();
          const image = await QRCode.toDataURL(result.qrCode, { width: 300, margin: 2, errorCorrectionLevel: 'M' });
          if (!this.destroyed) {
            this.qrImage = image;
            this.qrMemberLabel = miembro.nombre + ' ' + miembro.apellido;
          }
        } catch {
          this.notificationService.showError('No se pudo mostrar el QR. Puedes volver a emitirlo.');
        } finally { this.qrLoadingId = null; }
      },
      error: (error) => {
        this.qrLoadingId = null;
        this.notificationService.showError(error?.error?.estado === 'CANCELLED'
          ? 'Reemplazo cancelado. El QR anterior sigue vigente.'
          : 'QR sin confirmar. Comprueba tu sesion y reintenta: se conservara el mismo identificador de operacion.');
      }
    });
  }

  closeQr() { this.qrImage = ''; this.qrMemberLabel = ''; }

  cargarMiembros() {
    this.graphqlService.getMiembros().valueChanges.subscribe({
      next: (result: any) => {
        if (result.data && result.data.miembros) {
          this.miembros = result.data.miembros;
          console.log('Miembros cargados:', this.miembros.length);
        } else {
          console.error('Estructura de respuesta inesperada:', result);
          this.miembros = [];
        }
      },
      error: (error) => {
        console.error('Error al cargar miembros:', error);
        this.notificationService.showError('Error al cargar miembros');
        this.miembros = [];
      }
    });
  }

  toggleForm() {
    this.showForm = !this.showForm;
    if (!this.showForm) {
      this.resetForm();
    }
  }

  crearMiembro() {
    if (this.editMode) {
      this.guardarEdicion();
      return;
    }

    if (!this.nuevoMiembro.nombre || !this.nuevoMiembro.apellido ||
        !this.nuevoMiembro.direccion || !this.nuevoMiembro.telefono ||
        !this.nuevoMiembro.email || !this.nuevoMiembro.password) {
      this.notificationService.showAlert('Por favor complete todos los campos');
      return;
    }

    this.graphqlService.crearMiembro(this.nuevoMiembro).subscribe({
      next: (result: any) => {
        // Agregar el nuevo miembro al array local inmediatamente
        if (result.data && result.data.crearMiembroSinAuth) {
          this.miembros = [...this.miembros, result.data.crearMiembroSinAuth];
        }
        this.resetForm();
        this.showForm = false;
        this.notificationService.showSuccess('Miembro creado exitosamente (incluye usuario automático)');
      },
      error: (error) => {
        console.error('Error al crear miembro:', error);
        this.notificationService.showError('Error al crear miembro');
      }
    });
  }

  editarMiembro(miembro: any) {
    this.editMode = true;
    this.miembroEditando = miembro;
    this.nuevoMiembro = {
      nombre: miembro.nombre,
      apellido: miembro.apellido,
      direccion: miembro.direccion,
      telefono: miembro.telefono,
      email: miembro.email || '', // Mostrar email actual
      password: '' // Password se deja vacío para cambios opcionales
    };
    this.showForm = true;
  }

  guardarEdicion() {
    if (!this.nuevoMiembro.nombre || !this.nuevoMiembro.apellido ||
        !this.nuevoMiembro.direccion || !this.nuevoMiembro.telefono) {
      this.notificationService.showAlert('Por favor complete todos los campos obligatorios');
      return;
    }

    // Preparar datos para actualizar
    const datosActualizar = {
      nombre: this.nuevoMiembro.nombre,
      apellido: this.nuevoMiembro.apellido,
      direccion: this.nuevoMiembro.direccion,
      telefono: this.nuevoMiembro.telefono,
      email: this.nuevoMiembro.email || `${this.nuevoMiembro.nombre.toLowerCase()}@biblioteca.com`, // Email por defecto si está vacío
      password: this.nuevoMiembro.password || 'password123' // Password por defecto si está vacío
    };

    this.graphqlService.actualizarMiembro(this.miembroEditando.id, datosActualizar).subscribe({
      next: (result: any) => {
        // Actualizar el miembro en el array local inmediatamente creando un nuevo array
        if (result.data && result.data.actualizarMiembro) {
          const miembroActualizado = result.data.actualizarMiembro;
          this.miembros = this.miembros.map(miembro =>
            miembro.id === this.miembroEditando.id ? miembroActualizado : miembro
          );
        }
        this.resetForm();
        this.showForm = false;
        this.editMode = false;
        this.miembroEditando = null;
        this.notificationService.showSuccess('Miembro actualizado exitosamente');
      },
      error: (error) => {
        console.error('Error al actualizar miembro:', error);
        this.notificationService.showError('Error al actualizar miembro: ' + (error.message || 'Error desconocido'));
      }
    });
  }

  cambiarHabilitacion(miembro: any) {
    if (!this.authService.canManageMiembros()) {
      this.notificationService.showError('No tienes permiso para cambiar la habilitacion');
      return;
    }
    this.graphqlService.cambiarHabilitacionMiembro(miembro.id, !miembro.habilitado).subscribe({
      next: (result: any) => {
        const actualizado = result.data?.cambiarHabilitacionMiembro;
        if (!actualizado) {
          this.notificationService.showError('No se pudo actualizar la habilitaci?n');
          return;
        }
        this.miembros = this.miembros.map(m =>
          m.id === actualizado.id ? { ...m, habilitado: actualizado.habilitado } : m
        );
        this.notificationService.showSuccess('Habilitaci?n actualizada');
      },
      error: (error) => this.notificationService.showError(
        'Error al cambiar la habilitaci?n: ' + (error.message || 'Error desconocido')
      )
    });
  }

  eliminarMiembro(miembro: any) {
    if (this.notificationService.showConfirm(`¿Está seguro de que desea eliminar el miembro "${miembro.nombre} ${miembro.apellido}"?`)) {
      this.graphqlService.eliminarMiembro(miembro.id).subscribe({
        next: () => {
          // Eliminar del array local inmediatamente
          this.miembros = this.miembros.filter(m => m.id !== miembro.id);
          this.notificationService.showSuccess('Miembro eliminado exitosamente');
        },
        error: (error) => {
          console.error('Error al eliminar miembro:', error);
          this.notificationService.showError('Error al eliminar miembro: ' + (error.message || 'Error desconocido'));
        }
      });
    }
  }

  resetForm() {
    this.nuevoMiembro = {
      nombre: '',
      apellido: '',
      direccion: '',
      telefono: '',
      email: '',
      password: ''
    };
    this.editMode = false;
    this.miembroEditando = null;
  }
}
