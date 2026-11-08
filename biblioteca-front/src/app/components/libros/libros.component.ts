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
  selector: 'app-libros',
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
  templateUrl: './libros.component.html',
  styleUrl: './libros.component.css'
})
export class LibrosComponent implements OnInit {
  libros: any[] = [];
  displayedColumns: string[] = ['id', 'titulo', 'autor', 'categoria', 'disponible', 'acciones'];

  // Formulario
  showForm = false;
  editMode = false;
  libroEditando: any = null;
  nuevoLibro = {
    titulo: '',
    autor: '',
    categoria: '',
    disponible: true
  };

  constructor(
    private graphqlService: GraphqlService,
    private notificationService: NotificationService
  ) {}

  ngOnInit() {
    this.cargarLibros();
  }

  cargarLibros() {
    this.graphqlService.getLibros().valueChanges.subscribe({
      next: (result: any) => {
        this.libros = result.data.libros;
        console.log('Libros cargados:', this.libros.length);
      },
      error: (error) => {
        console.error('Error al cargar libros:', error);
        this.notificationService.showError('Error al cargar libros');
      }
    });
  }

  toggleForm() {
    this.showForm = !this.showForm;
    if (!this.showForm) {
      this.resetForm();
    }
  }

  crearLibro() {
    if (this.editMode) {
      this.guardarEdicion();
      return;
    }

    if (!this.nuevoLibro.titulo || !this.nuevoLibro.autor || !this.nuevoLibro.categoria) {
      this.notificationService.showAlert('Por favor complete todos los campos');
      return;
    }

    this.graphqlService.crearLibro(this.nuevoLibro).subscribe({
      next: (result: any) => {
        // Agregar el nuevo libro al array local inmediatamente
        if (result.data && result.data.crearLibro) {
          this.libros = [...this.libros, result.data.crearLibro];
        }
        this.resetForm();
        this.showForm = false;
        this.notificationService.showSuccess('Libro creado exitosamente');
      },
      error: (error) => {
        console.error('Error al crear libro:', error);
        this.notificationService.showError('Error al crear libro');
      }
    });
  }

  editarLibro(libro: any) {
    this.editMode = true;
    this.libroEditando = libro;
    this.nuevoLibro = {
      titulo: libro.titulo,
      autor: libro.autor,
      categoria: libro.categoria,
      disponible: libro.disponible
    };
    this.showForm = true;
  }

  guardarEdicion() {
    if (!this.nuevoLibro.titulo || !this.nuevoLibro.autor || !this.nuevoLibro.categoria) {
      this.notificationService.showAlert('Por favor complete todos los campos');
      return;
    }

    this.graphqlService.actualizarLibro(this.libroEditando.id, this.nuevoLibro).subscribe({
      next: (result: any) => {
        // Actualizar el libro en el array local inmediatamente creando un nuevo array
        if (result.data && result.data.actualizarLibro) {
          const libroActualizado = result.data.actualizarLibro;
          this.libros = this.libros.map(libro =>
            libro.id === this.libroEditando.id ? libroActualizado : libro
          );
        }
        this.resetForm();
        this.showForm = false;
        this.editMode = false;
        this.libroEditando = null;
        this.notificationService.showSuccess('Libro actualizado exitosamente');
      },
      error: (error) => {
        console.error('Error al actualizar libro:', error);
        this.notificationService.showError('Error al actualizar libro: ' + (error.message || 'Error desconocido'));
      }
    });
  }

  eliminarLibro(libro: any) {
    if (this.notificationService.showConfirm(`¿Está seguro de que desea eliminar el libro "${libro.titulo}"?`)) {
      this.graphqlService.eliminarLibro(libro.id).subscribe({
        next: () => {
          // Eliminar del array local inmediatamente
          this.libros = this.libros.filter(l => l.id !== libro.id);
          this.notificationService.showSuccess('Libro eliminado exitosamente');
        },
        error: (error) => {
          console.error('Error al eliminar libro:', error);
          this.notificationService.showError('Error al eliminar libro: ' + (error.message || 'Error desconocido'));
        }
      });
    }
  }

  resetForm() {
    this.nuevoLibro = {
      titulo: '',
      autor: '',
      categoria: '',
      disponible: true
    };
    this.editMode = false;
    this.libroEditando = null;
  }
}
