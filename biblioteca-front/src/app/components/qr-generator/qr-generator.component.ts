import { Component, OnInit, OnDestroy } from '@angular/core';
import { GraphqlService } from '../../services/graphql.service';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatBadgeModule } from '@angular/material/badge';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import * as QRCode from 'qrcode';
import { interval, Subscription } from 'rxjs';

@Component({
  selector: 'app-qr-generator',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatCardModule,
    MatTableModule,
    MatIconModule,
    MatBadgeModule,
    MatProgressSpinnerModule,
    MatTooltipModule
  ],
  templateUrl: './qr-generator.component.html',
  styleUrl: './qr-generator.component.css'
})
export class QrGeneratorComponent implements OnInit, OnDestroy {
  qrCode: string = '';
  qrCodeImage: string = '';
  loading = false;
  loadingMiembros = false;
  miembrosAdentro: any[] = [];
  miembrosAnteriores: any[] = [];
  displayedColumns: string[] = ['miembroNombre', 'miembroApellido', 'fechaEntrada', 'metodoAcceso'];

  // Para actualizaciones automáticas
  private updateInterval!: Subscription;
  private apolloSubscription!: Subscription;
  ultimaActualizacion: Date = new Date();
  autoUpdate = true;
  nuevosIngresos = 0;

  constructor(private graphqlService: GraphqlService) {}

  ngOnInit() {
    this.cargarMiembrosAdentro();
    this.iniciarActualizacionAutomatica();
  }

  ngOnDestroy() {
    if (this.updateInterval) {
      this.updateInterval.unsubscribe();
    }
    if (this.apolloSubscription) {
      this.apolloSubscription.unsubscribe();
    }
  }

  generarQR() {
    this.loading = true;
    this.graphqlService.generarQR().subscribe({
      next: async (result: any) => {
        this.qrCode = result.data.generarCodigoQR;

        // Generar imagen QR
        try {
          this.qrCodeImage = await QRCode.toDataURL(this.qrCode, {
            width: 300,
            margin: 2,
            color: {
              dark: '#000000',
              light: '#FFFFFF'
            }
          });
        } catch (error) {
          console.error('Error generando imagen QR:', error);
        }

        this.loading = false;
      },
      error: (error) => {
        console.error('Error al generar QR:', error);
        alert('Error al generar código QR');
        this.loading = false;
      }
    });
  }

  cargarMiembrosAdentro() {
    this.loadingMiembros = true;

    if (this.apolloSubscription) {
      this.apolloSubscription.unsubscribe();
    }

    this.apolloSubscription = this.graphqlService.getMiembrosAdentro().valueChanges.subscribe({
      next: (result: any) => {
        const nuevosMiembros = result.data.miembrosAdentro || [];

        // Detectar nuevos ingresos
        this.detectarNuevosIngresos(nuevosMiembros);

        this.miembrosAnteriores = [...this.miembrosAdentro];
        this.miembrosAdentro = nuevosMiembros;
        this.ultimaActualizacion = new Date();
        this.loadingMiembros = false;

        console.log(`Actualización: ${this.miembrosAdentro.length} miembros dentro`);
      },
      error: (error) => {
        console.error('Error al cargar miembros dentro:', error);
        this.loadingMiembros = false;
      }
    });
  }

  detectarNuevosIngresos(nuevosMiembros: any[]) {
    if (this.miembrosAnteriores.length > 0) {
      const idsAnteriores = this.miembrosAnteriores.map(m => m.id);
      const nuevosIngresos = nuevosMiembros.filter(m => !idsAnteriores.includes(m.id));

      if (nuevosIngresos.length > 0) {
        this.nuevosIngresos = nuevosIngresos.length;
        console.log(`${nuevosIngresos.length} nuevo(s) ingreso(s) detectado(s)`);

        // Resetear contador después de 3 segundos
        setTimeout(() => {
          this.nuevosIngresos = 0;
        }, 3000);
      }
    }
  }

  iniciarActualizacionAutomatica() {
    // Actualizar cada 10 segundos
    this.updateInterval = interval(10000).subscribe(() => {
      if (this.autoUpdate) {
        this.actualizarMiembros();
      }
    });
  }

  actualizarMiembros() {
    // Forzar refetch de Apollo
    this.graphqlService.getMiembrosAdentro().refetch();
  }

  toggleAutoUpdate() {
    this.autoUpdate = !this.autoUpdate;
    console.log(`Auto-actualización: ${this.autoUpdate ? 'activada' : 'desactivada'}`);
  }

  limpiarQR() {
    this.qrCode = '';
    this.qrCodeImage = '';
  }
}
