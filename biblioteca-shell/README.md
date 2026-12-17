# Biblioteca unificada con single-spa

URL local: http://localhost:9000

- `/administracion`: Angular existente, con rutas internas bajo ese prefijo.
- `/accesos`: React existente y su escáner, exclusivamente OPERADOR.
- `/analitica`: Vue, solo ocupación, última actualización, carga y error.

La raíz instancia Keycloak una sola vez (cliente público biblioteca-shell, Code +
PKCE S256). Pasa la misma instancia en customProps; Angular la recibe mediante
inyección y React omite su inicialización independiente. Vue recibe una función de
obtención/renovación del token. No se persisten tokens ni se envían por la URL.
La navegación de la barra usa single-spa; desmonta los módulos y detiene cámara,
temporizadores y peticiones de ocupación. Un refresh recupera SSO con Keycloak;
logout termina la sesión y desmonta el módulo protegido.

ADMINISTRADOR puede emitir QR y cambiar habilitación; OPERADOR puede consultar
miembros, registrar accesos y consultar ocupación. ADMINISTRADOR sin OPERADOR no
puede registrar movimientos. La prueba integral crea una cuenta temporal con
ambos roles, sin ampliar permisos de las cuentas existentes. También comprueba
cada rol individual. Las restricciones del servidor permanecen vigentes.

Vue consulta `/api/analitica/ocupacion`, proxy al mismo Laravel expuesto en 8003;
actualiza al montar, cada cinco segundos y mediante botón. Un error conserva el
último valor y hora conocidos y muestra que puede estar desactualizado.
Los otros proxies apuntan al Spring PostgreSQL actual (8082) y NestJS (3001).
No se cambian sus endpoints ni se amplía CORS.

```powershell
node keycloak/configure-shell.cjs
docker compose --env-file .env.control-accesos -f docker-compose.single-spa.yml up -d --build
node keycloak/run-browser-tests.cjs single-spa.spec.ts
```

Compose añade un único contenedor Nginx, sin volúmenes nuevos. El build produce
bundles separados de los tres frameworks; single-spa ejecuta bootstrap/mount/unmount
según ruta. No usa iframes. Los estilos de cada módulo se adjuntan al montar y se
retiran al desmontar. Se mantienen Angular 4200, React 4300 y todos los backends.
No publicar credenciales en los archivos de build; la raíz no necesita secretos.

La prueba usa una cámara simulada con MediaStream de canvas y el decodificador QR
real. Quedan por verificar permisos, foco e iluminación con cámara física.

Referencias: [single-spa lifecycles y props](https://single-spa.js.org/docs/configuration/),
[bootstrapApplication Angular](https://angular.dev/api/platform-browser/bootstrapApplication).

## Accesos offline (React en :9000)

El Service Worker precarga exclusivamente HTML/JS/CSS/recursos estaticos del build;
nunca cachea /api, peticiones POST, Keycloak, tokens o respuestas autenticadas.
Antes de usar sin red se debe abrir online y esperar la instalacion del worker.
IndexedDB biblioteca-access conserva cada lectura con operationId UUID v4,
cuenta sub, secuencia local, modo, QR y estado Pendiente. Solo tras respuesta
valida del servidor pasa a Confirmado o Rechazado. No hay confirmacion local de
habilitacion ni de entrada fisica. El QR se elimina al llegar a estado terminal.
No se guardan tokens; el dispositivo debe proteger su perfil del navegador, que
contiene QR de operaciones aun pendientes. Borrar datos del sitio elimina la cola.

Una referencia no secreta de la ultima cuenta OPERADOR permite recargar y capturar
Pendiente sin red; no acredita una sesion ni habilita llamadas al servidor.
Al reconectar, Keycloak recupera SSO o requiere login. Solo una sesion valida con
el mismo sub envia sus pendientes. Otra cuenta no los envia ni los muestra; quedan
en el dispositivo para su propietario. Logout borra la referencia offline pero
conserva pendientes. No se modifica el login independiente de React :4300.

La sincronizacion ordena por secuencia, con Web Locks para excluir otras pestanas.
Se detiene ante red, 401, 408, 429, 5xx o respuesta incompleta; no avanza el siguiente
pendiente hasta resolver el anterior. Otros 4xx quedan Rechazados y permiten seguir.
Se ejecuta con la sesion activa al reconectar y cada diez segundos, incluso desde
otro modulo. Background Sync solo despierta pestanas: nunca almacena credenciales
ni sincroniza por su cuenta sin sesion. Con todas las pestanas cerradas, la cola
espera a abrir la plataforma. Se requiere navegador con IndexedDB, Service Worker
y Web Locks en localhost/HTTPS. No se implementan Flutter offline ni SAGA.

Prueba: `node keycloak/run-browser-tests.cjs offline-access.spec.ts`.
