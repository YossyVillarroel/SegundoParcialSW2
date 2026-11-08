import { Injectable, Inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

@Injectable({
  providedIn: 'root'
})
export class NotificationService {

  constructor(@Inject(PLATFORM_ID) private platformId: Object) { }

  showAlert(message: string) {
    if (isPlatformBrowser(this.platformId)) {
      alert(message);
    } else {
      // En el servidor, solo loggear el mensaje
      console.log('Alert message:', message);
    }
  }

  showError(message: string) {
    this.showAlert(`Error: ${message}`);
  }

  showSuccess(message: string) {
    this.showAlert(`Éxito: ${message}`);
  }

  showConfirm(message: string): boolean {
    if (isPlatformBrowser(this.platformId)) {
      return confirm(message);
    } else {
      console.log('Confirm message:', message);
      return true; // En el servidor, siempre devolver true para las pruebas
    }
  }
}
