import { AuthService } from '../../services/auth.service';
import { of, throwError } from 'rxjs';
import { MiembrosComponent } from './miembros.component';
import { GraphqlService } from '../../services/graphql.service';
import { NotificationService } from '../../services/notification.service';

describe('Habilitaci?n de miembros', () => {
  let component: MiembrosComponent;
  let auth: jasmine.SpyObj<AuthService>;
  let graphql: jasmine.SpyObj<GraphqlService>;
  let notifications: jasmine.SpyObj<NotificationService>;

  beforeEach(() => {
    graphql = jasmine.createSpyObj('GraphqlService', ['cambiarHabilitacionMiembro', 'getMiembros']);
    notifications = jasmine.createSpyObj('NotificationService', ['showSuccess', 'showError']);
    auth = jasmine.createSpyObj('AuthService', ['canManageMiembros']);
    auth.canManageMiembros.and.returnValue(true);
    component = new MiembrosComponent(graphql, notifications, auth);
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

  it('conserva el estado y muestra el error cuando la mutation falla', () => {
    graphql.cambiarHabilitacionMiembro.and.returnValue(throwError(() => new Error('Sin sesi?n')));
    component.cambiarHabilitacion(component.miembros[0]);
    expect(component.miembros[0].habilitado).toBeFalse();
    expect(notifications.showError).toHaveBeenCalled();
    expect(notifications.showSuccess).not.toHaveBeenCalled();
  });
});
