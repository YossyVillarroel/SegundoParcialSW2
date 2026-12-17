# Operador móvil

El arranque predeterminado usa Keycloak y NestJS. El flujo anterior queda disponible
con `--dart-define=LEGACY_APP=true`; no se inicializa GraphQL ni notificaciones en el nuevo flujo.
No se guardan tokens ni credenciales de Keycloak en preferencias o SQLite. Los QR de
operaciones pendientes sí se guardan en el archivo privado `access_queue.sqlite` y
se eliminan al confirmar o rechazar la operación. Al reiniciar el proceso se vuelve
a autorizar mediante el navegador y su sesión SSO para poder enviar pendientes.

Cliente público `biblioteca-mobile`, Code + PKCE S256, sin secreto ni password grant.
Retorno de login y logout: `bo.biblioteca.operador:/oauthredirect`.
Aplicar sobre el realm existente: `node keycloak/configure-mobile.cjs`.
No modifica cuentas ni roles globales; verifica registro público desactivado.

Con Flutter en PATH, desde Biblio_app:

```powershell
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=KEYCLOAK_URL=http://10.0.2.2:8180 --dart-define=NESTJS_URL=http://10.0.2.2:3001
flutter build apk --debug --dart-define=KEYCLOAK_URL=http://10.0.2.2:8180 --dart-define=NESTJS_URL=http://10.0.2.2:3001
```

10.0.2.2 corresponde al emulador Android estándar. Las URLs se reciben por
dart-define y no tienen valores predeterminados. Para teléfono, proporcionar URLs
alcanzables desde el dispositivo (HTTPS para builds fuera de debug). No introducir secretos.
La APK debug, si se genera, queda en `build/app/outputs/flutter-apk/app-debug.apk`.

La instalación local actual publica servicios en loopback y Keycloak anuncia su
hostname del equipo. Los endpoints explícitos de AppAuth evitan discovery con URLs
inaccesibles, pero los formularios/redirecciones del navegador aún pueden apuntar
al hostname anunciado. Antes de probar un teléfono se necesita una ruta de red
o túnel que permita alcanzar ese mismo hostname y ambos servicios, manteniendo el
issuer esperado por NestJS. Cambiar el hostname global requiere coordinar los demás
clientes y servidores y queda fuera de este cambio. No asumir que una IP LAN por sí
sola resuelve el flujo. HTTP se habilita únicamente en Android debug.

Prueba en dispositivo: login OPERADOR, seleccionar operación, conceder cámara,
ingreso válido, ingreso repetido (409 sin cierre), egreso, QR reemplazado/desconocido,
miembro deshabilitado, error de red/GraphQL, expiración y cierre de sesión.
Cada lectura nueva requiere pulsar Escanear. Para reintentar una lectura ya guardada,
usar Sincronizar pendientes; no escanear otra vez, porque sería una operación nueva.
Validar el retorno del navegador, foco/permisos, suspensión y reanudación física.

## Cola SQLite y sincronización

Antes del primer POST, SQLite confirma una fila con UUID v4 `operationId`, secuencia
autoincremental, cuenta (`iss` + `sub`), destino NestJS, acción, QR y estado Pendiente.
Cada intento envía exactamente `{qrCode, operationId}` al mismo endpoint de NestJS.
El ID no cambia al cerrar/reabrir la app ni si se pierde una respuesta. NestJS ya
mantiene la idempotencia de visita y Outbox; Flutter no interpreta Pendiente como
un acceso confirmado ni modifica la ocupación localmente.

La cola persiste con `sqflite`; se procesa por secuencia y cuenta, de uno en uno.
Un UUID no puede repetirse en SQLite. Tras una respuesta completa del servidor pasa
a Confirmado o Rechazado, guardando el resultado y retirando el QR de esa fila.
Timeout, fallo de red, 401, 408, 429, 5xx o respuesta incompleta conservan Pendiente
y bloquean el siguiente envío hasta resolver el anterior. Otros 4xx son definitivos.
Si la app termina entre la respuesta y el commit local, el próximo intento usa el
mismo ID para recuperar el resultado del servidor sin duplicar visita ni evento.

Sincroniza después de iniciar sesión, al volver al primer plano, mediante botón y
cada diez segundos mientras está abierta en primer plano. No depende de considerar
Wi-Fi equivalente a Internet: una respuesta HTTP verificable decide el resultado.
En segundo plano o con la app cerrada no se promete ejecución; se retoma al abrir.
No se guarda el refresh token: después de cerrar el proceso se requiere autorizar
otra vez con Keycloak (SSO del navegador si sigue vigente). Renovar/cambiar sesión
está disponible cuando falle el refresco; los pendientes permanecen intactos.

Una referencia local no secreta de la última cuenta permite ver/capturar Pendiente
sin red después de reabrir. No valida una sesión ni autoriza solicitudes. Al iniciar
sesión con otra cuenta se muestra y envía solo su propia cola; las operaciones de
la cuenta anterior permanecen para cuando vuelva su propietario. No se usa username
ni sid como identidad: el cliente móvil debe entregar `sub` estable (scope basic ya
configurado). También se separan destinos: cambiar NESTJS_URL no redirige pendientes
a otro servidor. Cerrar sesión borra la referencia local, pero no las operaciones.

SQLite está en el espacio privado de la app, sin cifrado adicional. Proteger el
dispositivo: hay QR recuperables mientras sean pendientes. Borrar datos/desinstalar
elimina la cola; no hacerlo con operaciones sin sincronizar. No hay purga automática
ni exportación de filas, QR o tokens a los logs.

## Pruebas automatizadas

```powershell
flutter pub get
flutter analyze
flutter test test/access_client_test.dart test/access_queue_test.dart
```

`access_queue_test.dart` usa SQLite real en un archivo temporal mediante
`sqflite_common_ffi` (no un almacén en memoria simulado). Incluye:

- Persistencia tras cerrar/reabrir, IDs únicos y orden ingreso/egreso.
- Guardado anterior al POST, red caída y reconexión FIFO.
- Respuesta perdida con recibos de servidor simulados e igual ID tras reapertura.
- Cierre después del HTTP y antes del commit local.
- Cambio de cuenta, autorización con identidad distinta y recuperación del dueño.
- Sesión inválida/401/503, rechazo definitivo, QR retirado de estados terminales.
- Dos disparadores simultáneos y error de SQLite sin envío de la lectura.

`access_client_test.dart` cubre el contrato exacto, respuestas incompletas, estados
HTTP temporales/definitivos y bloqueo de cuenta distinta. El servidor de los tests
es un MockClient: queda pendiente repetir en dispositivo contra NestJS real y
comprobar sus conteos de visitas/Outbox y la ocupación de Vue tras sincronizar.
La documentación FFI indica sqlite3.dll incluida en Windows debug; en Linux se
necesita libsqlite3 del sistema.

Validación del 2026-11-10: `flutter pub get` completado y pubspec.lock actualizado.
Después de generar la APK se ejecutó `flutter test --reporter expanded`: **26/26
pruebas aprobadas**, incluidas las 25 de contrato/SQLite y el arranque del operador.
Se actualizó el test de arranque antiguo que aún esperaba la pantalla legacy.
`dart analyze lib/access_mobile` no encontró errores; informó dos advertencias de
comparaciones nulas innecesarias y cinco recomendaciones de estilo. Estas pruebas
HTTP usan MockClient: no equivalen al ciclo físico de escaneo e ingreso/egreso.

En teléfono: probar modo avión, cierre forzado y reapertura, reconexión con el mismo
operador, pérdida de respuesta, cambio entre dos cuentas y retorno a la original.
Comprobar que ningún Pendiente aparezca como Confirmado antes del servidor, que un
rechazo no cree visitas y que repetir el mismo ID no duplique eventos ni ocupación.

Referencias: https://pub.dev/packages/sqflite/versions/2.4.1 y
https://pub.dev/packages/sqflite_common_ffi/versions/2.3.4.

Integración nativa basada en la documentación de flutter_appauth:
https://pub.dev/packages/flutter_appauth/versions/8.0.3

## APK debug instalada por USB (2026-11-10)

Herramientas locales instaladas desde Flutter/Google oficiales, fuera del repositorio:

- Flutter 3.29.3 (tag oficial ea121f8859), Dart 3.7.2:
  `C:\Users\pinhe\AppData\Local\BiblioToolchain\flutter`.
- Android SDK: `C:\Users\pinhe\AppData\Local\Android\Sdk`, plataforma/build-tools 35,
  platform-tools/adb, NDK 27.0.12077973 y CMake 3.22.1.
- Java existente Temurin 21.0.11, Gradle 8.11.1 y AGP 8.9.1.

Licencias Android aceptadas y toolchain Android verificado por flutter doctor.
Se configuraron ANDROID_HOME, ANDROID_SDK_ROOT y PATH de usuario; una terminal/IDE
ya abierta puede conservar el PATH anterior, por eso los comandos usan rutas completas.
Se desactivaron web/desktop en este SDK local para compilar solo Android sin exigir
enlaces de plugins de escritorio. Android Studio no es necesario para esta compilación.
local.properties apunta a esta PC y sigue ignorado por Git.

La actualización inicial chocó con la firma de una app antigua del teléfono:
INSTALL_FAILED_UPDATE_INCOMPATIBLE. No se desinstaló ni se borraron sus datos.
La variante debug usa `applicationIdSuffix ".debug"` y nombre **Biblio Accesos debug**,
paquete `com.example.biblio_app.debug`, versión 1.0.0-debug. La configuración release
conserva su identificador. NDK se fijó en 27 para cubrir los requisitos de los plugins.

Compilación usada, desde Biblio_app:

```powershell
& "$env:LOCALAPPDATA\BiblioToolchain\flutter\bin\flutter.bat" build apk --debug --dart-define=KEYCLOAK_URL=http://localhost:8180 --dart-define=NESTJS_URL=http://localhost:3001
```

APK real, firmada debug (verificada con apksigner), minSdk 21 y targetSdk 35:

```text
C:\Users\pinhe\OneDrive\Documentos\UAGRN\sw2\Segundo parcial\2DO PARCIAL\SW2-P2-main\SW2-P2-main\Biblio_app\build\app\outputs\flutter-apk\app-debug.apk
```

Con el teléfono USB conectado, desbloqueado, depuración USB activa y clave RSA del
PC autorizada, ejecutar desde la raíz del repositorio:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$apk = Join-Path $PWD 'Biblio_app\build\app\outputs\flutter-apk\app-debug.apk'
& $adb -d reverse tcp:8180 tcp:8180
& $adb -d reverse tcp:3001 tcp:3001
& $adb -d install -r $apk
& $adb -d shell am start -W -n com.example.biblio_app.debug/com.example.biblio_app.MainActivity
```

Reaplicar los reverse al reconectar USB. localhost en el teléfono llega a la PC
mediante adb; no hay que exponer Docker a la LAN ni cambiar el issuer. Si hay más
de un dispositivo USB, sustituir `-d` por `-s` con el serial mostrado por `adb devices`.
No se incluyen credenciales en la APK y no se cambió la validación de tokens o certificados.

Verificado en Infinix X678B, Android 14 (API 34):

- APK instalada junto a la antigua; abre sin fallo y SQLite se inicializa.
- Chrome del teléfono accede al documento OIDC de Keycloak y a NestJS /health.
- Issuer exacto: `http://localhost:8180/realms/biblioteca`.
- Cliente público biblioteca-mobile, PKCE S256, scope basic; registro público desactivado.
- Login con cuenta local de prueba OPERADOR y retorno nativo a la app por
  `bo.biblioteca.operador:/oauthredirect`; cola y sincronización disponibles.
- Logout y retorno a la pantalla de login; sesión de prueba cerrada al terminar.

En la validación inicial quedaban pendientes cámara/QR y el ciclo offline físico.
La siguiente prueba actualiza esos puntos. No se borraron ni recrearon volúmenes Docker.

## Validación física ejecutada — 2026-11-12

Dispositivo real Infinix X678B, Android 14, conectado por USB. Se reutilizó
`com.example.biblio_app.debug`, versión `1.0.0-debug`: su SHA-256 coincide con la
APK debug local. No se compiló, reinstaló, desinstaló ni limpió la app.

El usuario realizó todos los escaneos con la cámara física; no se inyectaron
lecturas ni imágenes simuladas. Flutter utiliza el lector QR, sin la CNN que
está integrada en React.

- Se habilitó un miembro temporal y se emitió su QR desde Angular en
  `http://localhost:9000/administracion`; el QR se mostró en Chrome de la PC.
- Con el QR desenfocado, según la presentación confirmada por el usuario, no
  aparecieron operaciones nuevas en SQLite ni visitas en MongoDB. Con el QR
  nítido se confirmó un ingreso: una visita, un evento y un recibo.
- El egreso físico cerró esa misma visita: una visita cerrada y dos eventos.
- Se retiró exclusivamente `adb reverse tcp:3001`; Chrome del teléfono dejó
  de alcanzar NestJS. Keycloak 8180 seguía accesible y NestJS seguía respondiendo
  en la PC. No se detuvo ningún servicio ni se dependió de apagar Wi-Fi.
- El siguiente ingreso físico quedó Pendiente en SQLite, sin crear otra visita
  en el servidor. Se hizo `am force-stop` y se reabrió la app, sin borrar datos:
  el Pendiente siguió visible y conservó exactamente su `operationId`.
- Se repuso 3001 y se renovó la sesión de la misma cuenta OPERADOR. Durante la
  prueba el USB se reconectó y perdió también el túnel de 8180 y el forward de
  diagnóstico; se recuperaron y se completó el callback de Keycloak sin releer
  el QR. El pendiente pasó a Confirmado una sola vez.
- Dos solicitudes adicionales desde Sincronizar no generaron duplicados. Antes
  del último egreso había dos visitas, tres eventos y tres recibos. El último
  escaneo físico cerró la segunda visita: **dos visitas cerradas, cuatro eventos
  y cuatro recibos**.

Al terminar, Chrome del propio teléfono recibió HTTP 200 de NestJS `/health` y
del documento OIDC de Keycloak. Issuer verificado:
`http://localhost:8180/realms/biblioteca`. Quedan activos solo los reverse de
8180 y 3001 necesarios para la APK; el forward temporal de diagnóstico se retiró.
La sesión de prueba se cerró y la ventana del QR temporal se cerró.

### Datos anteriores y limpieza

Había cinco operaciones locales anteriores, tres Pendientes. Se escogió una
cuenta OPERADOR de prueba aislada de esos pendientes; si la cuenta habitual de
prueba tenía cola pendiente se creó otra temporal con solo OPERADOR. Las cinco
filas anteriores conservaron todos sus campos y los tres pendientes anteriores
no se enviaron durante esta prueba.

Se retiraron únicamente el miembro/usuario temporal, QR/SAGA, las dos visitas,
los cuatro recibos y sus eventos/proyecciones analíticas. La cuenta Keycloak
temporal, si se creó, también se retiró; las cuentas existentes se conservaron.
Las huellas del histórico de MongoDB y DynamoDB y el listado/conteo original de
miembros/usuarios coinciden con el inicio.

**Cuatro filas Confirmado de esta prueba permanecen en SQLite**, con los QR ya
retirados por el flujo normal de confirmación. La APK no ofrece borrado selectivo;
no se sobrescribió ni borró su base para retirarlas. Los tres pendientes previos
siguen intactos para su cuenta original. No se borraron datos de la app ni
volúmenes Docker.

Evidencia agregada, sin credenciales ni QR: `PHYSICAL_TEST_RESULTS.json`.
Controlador reutilizable: `keycloak/mobile-physical-test.cjs`; se ejecuta desde
PowerShell en la raíz con `node keycloak/mobile-physical-test.cjs` y requiere
los servicios y las cuentas de prueba locales ya configurados. Comandos
interactivos: `init`, `connectivity`, `login`, `entry`, `exit`, `check`,
`verify online-entry`, `verify online-exit`, `block`, `blocked`,
`verify offline-pending`, `restart`, `verify offline-reopened`, `restore`,
`login`, `verify offline-synced`, `sync`, `verify final-exit`, `cleanup`, `done`.
`entry` y `exit` solo seleccionan la operación y abren el lector: el usuario
siempre realiza los escaneos físicos. No ejecutar `cleanup` con una visita abierta.

Pendiente: retirar selectivamente las cuatro filas locales mediante una función
de mantenimiento de la app, si se requiere; resolver los tres pendientes previos
con su cuenta y su contexto original. Pérdida de respuesta HTTP y cambio entre
cuentas siguen cubiertos por pruebas automatizadas, no por esta prueba física.
