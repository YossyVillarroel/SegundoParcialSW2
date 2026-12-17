import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { AccessControlService } from './access-control.service';
import { environment } from '../../environments/environment';
describe('sagaId estable para QR', () => {
  let service: AccessControlService, http: HttpTestingController;
  const member = '987654321';
  const key = 'biblioteca.qr-saga:' + environment.accessControlUrl + ':' + member;
  const url = environment.accessControlUrl + '/miembros/' + member + '/qr';
  beforeEach(() => {
    localStorage.removeItem(key);
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(AccessControlService);http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify();localStorage.removeItem(key); });
  it('perdida de respuesta conserva ID y siguiente intento lo reutiliza', () => {
    service.issueQr(member).subscribe({ error: () => {} });
    const first = http.expectOne(url), id = first.request.body.sagaId;
    expect(typeof id).toBe('string');first.error(new ProgressEvent('error'));
    expect(localStorage.getItem(key)).toBe(id);
    service.issueQr(member).subscribe();const second = http.expectOne(url);
    expect(second.request.body.sagaId).toBe(id);
    second.flush({ miembroId: member, sagaId: id, estado: 'COMPLETED', qrCode: 'A'.repeat(43) });
    expect(localStorage.getItem(key)).toBeNull();
  });
  it('cancelacion terminal libera ID para una nueva solicitud explicita', () => {
    service.issueQr(member).subscribe({ error: () => {} });const first = http.expectOne(url), id = first.request.body.sagaId;
    first.flush({ estado: 'CANCELLED' }, { status: 409, statusText: 'Conflict' });
    expect(localStorage.getItem(key)).toBeNull();
    service.issueQr(member).subscribe();const second = http.expectOne(url);
    expect(second.request.body.sagaId === id).toBeFalse();
    second.flush({ miembroId: member, estado: 'COMPLETED', qrCode: 'A'.repeat(43) });
  });
  it('resultado sin completar no borra la operacion pendiente', () => {
    service.issueQr(member).subscribe();const request = http.expectOne(url), id = request.request.body.sagaId;
    request.flush({ estado: 'PG_REGISTERED' });expect(localStorage.getItem(key)).toBe(id);
  });
});
