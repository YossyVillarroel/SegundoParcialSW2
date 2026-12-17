# Control de Accesos web (React)

URL local: http://localhost:4300. Proyecto Compose independiente, sin volumenes
propios y sin single-spa. Angular :4200 conserva la gestion de miembros; React
registra accesos mediante REST :3001. GraphQL :8082 permanece en PostgreSQL.

## Inicio

Requiere los servicios actuales Angular, Keycloak, PostgreSQL, MongoDB y NestJS.
Desde la raiz, configurar solo el nuevo cliente (idempotente, no reimporta realm):

```powershell
node keycloak/configure-access-web.cjs
docker compose -f docker-compose.access-web.yml build react-access-web
docker compose -f docker-compose.access-web.yml up -d
```

El cliente biblioteca-control-accesos es publico: Authorization Code con PKCE
S256 obligatorio, sin client secret, sin implicit ni password grant. Usa el realm
biblioteca, la audiencia biblioteca-backend y los roles existentes. Retorno y
logout: http://localhost:4300/. No modifica cuentas ni el registro publico cerrado.
Las URLs son configuracion publica en src/auth.ts y src/main.tsx. No se usan
archivos de credenciales en el build. Tokens solo en memoria; check-sso restaura
sesion al recargar y updateToken renueva antes de una operacion. Logout cierra
la sesion Keycloak y libera la camara. Cuentas sin OPERADOR no acceden al escaner.

NestJS permite CORS solo desde http://localhost:4200 y http://localhost:4300.
Si el backend aun no incluye esa configuracion, reconstruir solo control-accesos
con docker-compose.access-control.yml y reiniciarlo con --no-deps. No borrar
volumenes ni reiniciar los otros motores para desplegar esta interfaz.

## Flujo

1. ADMINISTRADOR abre Miembros en Angular. Emitir o reemplazar QR pide
   confirmacion siempre, pues una sesion nueva no sabe si existe un QR previo.
   Se llama POST /miembros/:miembroId/qr con su token y se muestra una imagen
   generada localmente. Cancelar no envia la peticion. La imagen solo permanece
   en memoria; cerrar la tarjeta o salir elimina la vista. El codigo no se imprime.
2. OPERADOR inicia sesion en React y elige Ingreso o Egreso antes de activar
   la camara. El lector usa html5-qrcode sobre video de getUserMedia; no abre
   URLs contenidas en QR. Solo admite el formato opaco del servicio.
3. Cada lectura pausa el escaner y bloquea el envio de forma sincrona. Solo
   envia {qrCode} al endpoint seleccionado. Radios y controles no se pueden
   cambiar durante la peticion. Al terminar se requiere Escanear otro QR para
   rearmar: un QR mantenido ante la camara no genera envios automaticos repetidos.
4. El resultado distingue ingreso, egreso, conflicto y rechazo. Un ingreso
   repetido muestra 409 y que la visita sigue abierta; nunca ejecuta un egreso
   automaticamente. Las reglas de habilitacion y unicidad permanecen en NestJS.

La camara se activa solo mediante un gesto del operador. Detener camara, cerrar
sesion o abandonar la vista detiene las pistas de video. No se suben fotos ni
video: la decodificacion es local y solo el qrCode viaja a la API.

## Pruebas de navegador

Desde la raiz, con Chrome local y dependencias de biblioteca-front instaladas:

```powershell
node keycloak/run-browser-tests.cjs
```

Incluye las pruebas OIDC anteriores y e2e/access-web.spec.ts. Esta ultima emite
el QR mediante la UI Angular, comprueba cancelacion y reemplazo, y alimenta una
camara simulada con la imagen que Angular mostro. El MediaStream procede de
canvas.captureStream y el decodificador QR real procesa sus fotogramas; no se
simulan ni el resultado del decodificador ni las respuestas de NestJS. Solo se
retrasa una respuesta para comprobar el bloqueo durante procesamiento.

Se verifican QR reemplazado rechazado, ingreso 201, repetido 409 sin cierre y
egreso 200, con comprobacion directa de visitas MongoDB. Tambien se comprueban
sesion al recargar, logout y falta de interfaz de escaneo sin OPERADOR. Se restaura
la habilitacion original y se eliminan solo el miembro, su cuenta, QR y visitas
temporales. No se guardan trazas, capturas, tokens ni codigos en archivos.

Pendiente con camara fisica: permisos del navegador, seleccion de lente frontal/
trasera, enfoque, luz, distancia y lectura de QR impreso o en otra pantalla, en
los dispositivos reales que se utilizaran. En localhost funciona el contexto
seguro del navegador; acceder desde otro dispositivo requiere configurar un
origen HTTPS y sus retornos/CORS, no cambiar las URLs locales a ciegas.

Referencias: [Keycloak JS](https://www.keycloak.org/securing-apps/javascript-adapter)
y [lector html5-qrcode](https://scanapp.org/html5-qrcode-docs/docs/intro).
