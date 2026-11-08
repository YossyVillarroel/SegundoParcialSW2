import { Component, OnInit } from '@angular/core';
import { GraphqlService } from '../../services/graphql.service';
import { NotificationService } from '../../services/notification.service';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { FormControl } from '@angular/forms';
import { Observable } from 'rxjs';
import { map, startWith } from 'rxjs/operators';

@Component({
  selector: 'app-prestamos',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatTableModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCardModule,
    MatIconModule,
    MatAutocompleteModule,
    MatDatepickerModule,
    MatNativeDateModule
  ],
  templateUrl: './prestamos.component.html',
  styleUrl: './prestamos.component.css'
})
export class PrestamosComponent implements OnInit {
  prestamos: any[] = [];
  displayedColumns: string[] = ['id', 'miembro', 'libro', 'fechaPrestamo', 'fechaDevolucionEsperada', 'fechaDevolucionReal', 'acciones'];

  // Datos para los autocompletes
  miembros: any[] = [];
  libros: any[] = [];

  // Form Controls para autocomplete
  miembroControl = new FormControl();
  libroControl = new FormControl();
  fechaControl = new FormControl();

  // Observables para filtrado
  filteredMiembros!: Observable<any[]>;
  filteredLibros!: Observable<any[]>;

  // Formulario
  showForm = false;
  miembroSeleccionado: any = null;
  libroSeleccionado: any = null;
  nuevoPrestamo = {
    miembroId: '',
    libroId: '',
    fechaDevolucionEsperada: ''
  };

  constructor(
    private graphqlService: GraphqlService,
    private notificationService: NotificationService
  ) {}

  ngOnInit() {
    this.cargarPrestamos();
    this.cargarMiembros();
    this.cargarLibros();
    this.inicializarFiltros();
  }

  cargarPrestamos() {
    this.graphqlService.getPrestamos().valueChanges.subscribe({
      next: (result: any) => {
        this.prestamos = result.data.prestamos;
        console.log('Préstamos cargados:', this.prestamos.length);
      },
      error: (error) => {
        console.error('Error al cargar préstamos:', error);
        this.notificationService.showError('Error al cargar préstamos');
      }
    });
  }

  toggleForm() {
    this.showForm = !this.showForm;
    if (!this.showForm) {
      this.resetForm();
    }
  }

  cargarMiembros() {
    this.graphqlService.getMiembros().valueChanges.subscribe({
      next: (result: any) => {
        this.miembros = result.data.miembros;
      },
      error: (error) => {
        console.error('Error al cargar miembros:', error);
        this.notificationService.showError('Error al cargar miembros');
      }
    });
  }

  cargarLibros() {
    this.graphqlService.getLibros().valueChanges.subscribe({
      next: (result: any) => {
        this.libros = result.data.libros;
      },
      error: (error) => {
        console.error('Error al cargar libros:', error);
        this.notificationService.showError('Error al cargar libros');
      }
    });
  }

  inicializarFiltros() {
    // Filtro para miembros
    this.filteredMiembros = this.miembroControl.valueChanges.pipe(
      startWith(''),
      map(value => this._filterMiembros(value || ''))
    );

    // Filtro para libros
    this.filteredLibros = this.libroControl.valueChanges.pipe(
      startWith(''),
      map(value => this._filterLibros(value || ''))
    );
  }

  private _filterMiembros(value: string): any[] {
    if (typeof value !== 'string') return this.miembros;

    const filterValue = value.toLowerCase();
    return this.miembros.filter(miembro =>
      `${miembro.nombre} ${miembro.apellido}`.toLowerCase().includes(filterValue) ||
      miembro.id.toString().includes(filterValue)
    );
  }

  private _filterLibros(value: string): any[] {
    if (typeof value !== 'string') return this.libros;

    const filterValue = value.toLowerCase();
    return this.libros.filter(libro =>
      libro.titulo.toLowerCase().includes(filterValue) ||
      libro.autor.toLowerCase().includes(filterValue) ||
      libro.id.toString().includes(filterValue)
    );
  }

  displayMiembro(miembro: any): string {
    return miembro ? `${miembro.nombre} ${miembro.apellido} (ID: ${miembro.id})` : '';
  }

  displayLibro(libro: any): string {
    return libro ? `${libro.titulo} - ${libro.autor} (ID: ${libro.id})` : '';
  }

  onMiembroSelected(miembro: any) {
    this.miembroSeleccionado = miembro;
    this.nuevoPrestamo.miembroId = miembro.id.toString();
  }

  onLibroSelected(libro: any) {
    this.libroSeleccionado = libro;
    this.nuevoPrestamo.libroId = libro.id.toString();

    // Mostrar advertencia si el libro no está disponible
    if (!libro.disponible) {
      this.notificationService.showAlert('⚠️ Advertencia: Este libro no está disponible actualmente');
    }
  }

  getNombreMiembro(miembroId: string): string {
    const miembro = this.miembros.find(m => m.id.toString() === miembroId);
    return miembro ? `${miembro.nombre} ${miembro.apellido}` : 'Miembro no encontrado';
  }

  getTituloLibro(libroId: string): string {
    const libro = this.libros.find(l => l.id.toString() === libroId);
    return libro ? libro.titulo : 'Libro no encontrado';
  }

  onFechaSelected(event: any) {
    const fecha = event.value;
    if (fecha) {
      // Formatear fecha para el backend (ISO string)
      this.nuevoPrestamo.fechaDevolucionEsperada = fecha.toISOString().split('T')[0];
    }
  }

  crearPrestamo() {
    if (!this.nuevoPrestamo.miembroId || !this.nuevoPrestamo.libroId || !this.nuevoPrestamo.fechaDevolucionEsperada) {
      this.notificationService.showAlert('Por favor complete todos los campos');
      return;
    }

    // Declarar las variables de fecha una sola vez
    const fechaActual = new Date();
    const fechaDevolucion = new Date(this.nuevoPrestamo.fechaDevolucionEsperada);

    // Validar que el libro esté disponible
    if (this.libroSeleccionado && !this.libroSeleccionado.disponible) {
      if (!this.notificationService.showConfirm('El libro seleccionado no está disponible. ¿Desea continuar de todos modos?')) {
        return;
      }
    }

    // Validar que la fecha de devolución sea futura
    if (fechaDevolucion <= fechaActual) {
      this.notificationService.showAlert('La fecha de devolución debe ser posterior a la fecha actual');
      return;
    }

    // Crear el objeto con la estructura exacta esperada por el backend
    // Formatear fechas en formato LocalDateTime (YYYY-MM-DDTHH:mm:ss) sin zona horaria
    const formatDateForSpring = (date: Date): string => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const hours = String(date.getHours()).padStart(2, '0');
      const minutes = String(date.getMinutes()).padStart(2, '0');
      const seconds = String(date.getSeconds()).padStart(2, '0');
      return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
    };

    const prestamoInput = {
      fechaPrestamo: formatDateForSpring(fechaActual),
      fechaDevolucionEsperada: formatDateForSpring(fechaDevolucion),
      fechaDevolucionReal: null,
      estado: true,
      multa: 0.0,
      libroId: parseInt(this.nuevoPrestamo.libroId),
      miembroId: parseInt(this.nuevoPrestamo.miembroId)
    };

    console.log('Enviando préstamo con estructura completa:', prestamoInput);

    this.graphqlService.crearPrestamo(prestamoInput).subscribe({
      next: (result: any) => {
        console.log('Préstamo creado exitosamente:', result);
        // Agregar el nuevo préstamo al array local inmediatamente
        if (result.data && result.data.crearPrestamo) {
          this.prestamos = [...this.prestamos, result.data.crearPrestamo];
        }
        this.resetForm();
        this.showForm = false;
        this.notificationService.showSuccess('Préstamo creado exitosamente');
      },
      error: (error) => {
        console.error('Error al crear préstamo:', error);
        this.notificationService.showError('Error al crear préstamo: ' + (error.message || 'Error desconocido'));
      }
    });
  }

  resetForm() {
    this.nuevoPrestamo = {
      miembroId: '',
      libroId: '',
      fechaDevolucionEsperada: ''
    };

    // Limpiar form controls
    this.miembroControl.reset();
    this.libroControl.reset();
    this.fechaControl.reset();

    // Limpiar selecciones
    this.miembroSeleccionado = null;
    this.libroSeleccionado = null;
  }

  eliminarPrestamo(prestamo: any) {
    if (this.notificationService.showConfirm(`¿Está seguro de eliminar el préstamo #${prestamo.id}?`)) {
      this.graphqlService.eliminarPrestamo(prestamo.id).subscribe({
        next: () => {
          // Remover el préstamo del array local inmediatamente
          this.prestamos = this.prestamos.filter(p => p.id !== prestamo.id);
          this.notificationService.showSuccess('Préstamo eliminado exitosamente');
        },
        error: (error) => {
          console.error('Error al eliminar préstamo:', error);
          this.notificationService.showError('Error al eliminar préstamo: ' + (error.message || 'Error desconocido'));
        }
      });
    }
  }
}
