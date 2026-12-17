import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { catchError, tap, throwError } from 'rxjs';
export interface MemberQr { miembroId: string; qrCode: string; sagaId?: string; estado?: string; }
@Injectable({ providedIn: 'root' })
export class AccessControlService {
  constructor(private http: HttpClient) {}
  issueQr(memberId: string | number) {
    const key = 'biblioteca.qr-saga:' + environment.accessControlUrl + ':' + String(memberId);
    let sagaId = localStorage.getItem(key);
    if (!sagaId) { sagaId = crypto.randomUUID(); localStorage.setItem(key, sagaId); }
    return this.http.post<MemberQr>(environment.accessControlUrl + '/miembros/' + encodeURIComponent(String(memberId)) + '/qr', { sagaId }).pipe(
      tap(result => { if (result.estado === 'COMPLETED' && result.sagaId === sagaId &&
        typeof result.qrCode === 'string' && /^[A-Za-z0-9_-]{43}$/.test(result.qrCode)) localStorage.removeItem(key); }),
      catchError(error => {
        if (['CANCELLED', 'COMPLETED'].includes(error?.error?.estado)) localStorage.removeItem(key);
        return throwError(() => error);
      })
    );
  }
}
