import { AccessControlService } from '../../services/access-control.service';
import { AuthService } from '../../services/auth.service';
import { of, throwError } from 'rxjs';
import { MiembrosComponent } from './miembros.component';
import { GraphqlService } from '../../services/graphql.service';
import { NotificationService } from '../../services/notification.service';

describe('Habilitaci?n de miembros', () => {
  let component: MiembrosComponent;
  let access: jasmine.SpyObj<AccessControlService>;
  let auth: jasmine.SpyObj<AuthService>;
  let graphql: jasmine.SpyObj<GraphqlService>;
  let notifications: jasmine.SpyObj<NotificationService>;

  beforeEach(() => {
    graphql = jasmine.createSpyObj('GraphqlService', ['cambiarHabilitacionMiembro', 'getMiembros']);
    notifications = jasmine.createSpyObj('NotificationService', ['showSuccess', 'showError', 'showConfirm']);
    auth = jasmine.createSpyObj('AuthService', ['canManageMiembros', 'hasRole']);
    auth.canManageMiembros.and.returnValue(true);
    access = jasmine.createSpyObj('AccessControlService', ['issueQr']);
    auth.hasRole.and.returnValue(true);
    component = new MiembrosComponent(graphql, notifications, auth, access);
    component.miembros = [{ id: '1', nombre: 'Prueba', habilitado: false }];
  });

  it('env?a solo id y estado; actualiza la fila al confirmar y recarga el estado del servidor', () => {
    graphql.cambiarHabilitacionMiembro.and.returnValue(of({
      data: { cambiarHabilitacionMiembro: { id: '1', habilitado: true } }
    }));
    component.cambiarHabilitacion(component.miembros[0]);
    expect(graphql.cambiarHabilitacionMiembro).toHaveBeenCalledWith('1', true);
    expect(component.miembros[0].habilitado).toBeTrue();
    expect(component.miembros[0].nombre).toBe('Prueba');
    graphql.getMiembros.and.returnValue({ valueChanges: of({
      data: { miembros: [{ id: '1', habilitado: true }] }
    }) } as any);
    component.cargarMiembros();
    expect(component.miembros[0].habilitado).toBeTrue();
  });

  it('no envia la mutation desde la interfaz sin rol administrador', () => {
    auth.canManageMiembros.and.returnValue(false);
    component.cambiarHabilitacion(component.miembros[0]);
    expect(graphql.cambiarHabilitacionMiembro).not.toHaveBeenCalled();
    expect(component.miembros[0].habilitado).toBeFalse();
  });

  it('no emite QR sin administrador o al cancelar el reemplazo', () => {
    auth.hasRole.and.returnValue(false);
    component.emitirQr(component.miembros[0]);
    expect(access.issueQr).not.toHaveBeenCalled();
    auth.hasRole.and.returnValue(true);
    notifications.showConfirm.and.returnValue(false);
    component.emitirQr(component.miembros[0]);
    expect(access.issueQr).not.toHaveBeenCalled();
  });

  it('informa errores de emision y libera el bloqueo', () => {
    notifications.showConfirm.and.returnValue(true);
    access.issueQr.and.returnValue(throwError(() => new Error('Servicio no disponible')));
    component.emitirQr(component.miembros[0]);
    expect(access.issueQr).toHaveBeenCalledWith('1');
    expect(component.qrLoadingId).toBeNull();
    expect(component.qrImage).toBe('');
    expect(notifications.showError).toHaveBeenCalled();
  });
  it('no muestra un QR de una SAGA sin completar', () => {
    notifications.showConfirm.and.returnValue(true);
    access.issueQr.and.returnValue(of({ miembroId: '1', estado: 'PG_REGISTERED', qrCode: 'A'.repeat(43) }));
    component.emitirQr(component.miembros[0]);
    expect(component.qrImage).toBe('');expect(notifications.showError).toHaveBeenCalled();
  });

  it('conserva el estado y muestra el error cuando la mutation falla', () => {
    graphql.cambiarHabilitacionMiembro.and.returnValue(throwError(() => new Error('Sin sesi?n')));
    component.cambiarHabilitacion(component.miembros[0]);
    expect(component.miembros[0].habilitado).toBeFalse();
    expect(notifications.showError).toHaveBeenCalled();
    expect(notifications.showSuccess).not.toHaveBeenCalled();
  });
});
