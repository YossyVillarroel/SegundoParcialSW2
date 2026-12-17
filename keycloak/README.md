# Biblioteca local con Keycloak

Angular: http://localhost:4200. Backend protegido: http://localhost:8081/graphql.
Realm biblioteca: http://localhost:8180. MySQL y su volumen original se conservan.
El backend legacy en :8080 se mantiene configurado, pero queda detenido despues
de aprobar las pruebas de navegador. No hay migracion a PostgreSQL.

## Cliente Angular

biblioteca-angular es publico, con Authorization Code, PKCE obligatorio S256,
implicit y password grant desactivados. Retornos permitidos: /, /login,
/dashboard y /dashboard/* en http://localhost:4200. El cierre de sesion retorna
a http://localhost:4200/login. Web origin exacto: http://localhost:4200.
Incluye audiencia biblioteca-backend y los roles existentes ADMINISTRADOR y
OPERADOR. Angular no contiene secretos; el adaptador mantiene tokens en memoria.
La sesion se restaura al recargar mediante check-sso y se renueva antes de
consultar GraphQL. Las rutas del panel requieren sesion. El boton de habilitacion
solo aparece para ADMINISTRADOR; la autorizacion definitiva reside en el servidor.

La configuracion Angular keycloak desactiva SSR/prerender para inicializar OIDC
solo en el navegador. Las configuraciones development y production existentes
conservan el modo legacy para reversion; no usar esas configuraciones en el
entorno Keycloak. El archivo environment.keycloak.ts apunta a :8081.

## Inicio o reconstruccion

Desde la raiz, con Docker, MySQL existente y migracion de miembros ya aplicada:

```powershell
node keycloak/init-local.cjs
docker compose --profile keycloak --env-file .env --env-file .env.keycloak -f docker-compose.yml -f docker-compose.keycloak.yml up -d --no-deps keycloak biblio-back-keycloak
node keycloak/configure-angular.cjs
docker compose --profile keycloak --env-file .env --env-file .env.keycloak -f docker-compose.yml -f docker-compose.keycloak.yml build biblioteca-front
docker compose --profile keycloak --env-file .env --env-file .env.keycloak -f docker-compose.yml -f docker-compose.keycloak.yml up -d --no-deps biblioteca-front
```

Esperar a que Keycloak este listo antes de configurar el cliente. Para un
backend nuevo, ejecutar build biblio-back-keycloak antes de up. No se inician KPIs.
El perfil Compose keycloak es obligatorio al incluir el complemento.
configure-angular.cjs actualiza solo el cliente y sus scope mappings mediante
Admin API: no reimporta el realm ni cambia usuarios o contrasenas existentes.

Las claves aleatorias residen en .env.keycloak, ignorado por Git. init-local.cjs
no las imprime ni sobrescribe. keycloak/.env.example contiene marcadores.
admin.prueba y operador.prueba tienen los roles indicados. La cuenta bootstrap
solo administra Keycloak. El import de biblioteca-realm.json referencia
variables de entorno y se omite cuando el realm ya existe; modificar el archivo
.env.keycloak no cambia las claves ya almacenadas. No borrar volumenes.

## Pruebas

Instalar dependencias de biblioteca-front y usar Node >=20 y Chrome local:

```powershell
node keycloak/run-browser-tests.cjs
```

Tambien disponible como npm run test:oidc desde biblioteca-front. El ejecutor
redacta valores sensibles incluso ante errores. No guarda tokens, trazas,
capturas o sesiones. Playwright prueba el flujo real OIDC de ambos roles,
PKCE S256, solicitudes a :8081, recarga, persistencia y proteccion tras logout.
Crea y elimina un miembro ficticio. OPERADOR no ve la accion y su llamada directa
con su token de navegador es rechazada sin cambiar el estado. La preparacion
del fixture usa el cliente biblioteca-backend de pruebas; Angular nunca usa ese
password grant. Evitar pruebas concurrentes sobre el mismo fixture.

Tras aprobar los dos casos, detener solo el legacy:

```powershell
docker stop biblio-back
```

El smoke-test.cjs del paso anterior requiere :8080 para comprobar el JWT viejo;
no se ejecuta con el legacy detenido. Las pruebas actuales funcionan sin :8080.

## Reversion local

```powershell
docker compose -f docker-compose.yml up -d --no-deps biblio-back biblioteca-front
```

Esto restaura el comando Angular legacy y arranca :8080. No borra contenedores,
tablas ni volumenes. No reconstruir ni iniciar otros servicios. En legacy la
mutation vuelve al permiso provisional de usuario autenticado; no es el modo
con restriccion exclusiva de administrador. Usar el complemento Keycloak para
regresar al modo protegido. No emplear docker compose down -v.

## Seguridad y limites locales

En prod,keycloak Spring valida firma RS256 con JWKS, emisor, tiempos y audiencia
biblioteca-backend. El filtro JWT viejo no forma parte de esa cadena. La mutation
exige JwtAuthenticationToken y ROLE_ADMINISTRADOR. El JWT anterior no la autoriza.
DDL sigue validate y semillas desactivadas. El resto de operaciones conserva
su politica existente; este paso no implementa una politica integral de roles.

Keycloak usa start-dev y almacenamiento dev-file en keycloak_data. HTTP y el
password grant de biblioteca-backend son solo para pruebas locales, no para
Angular. Pendiente para produccion: HTTPS, configuracion y almacenamiento
adecuados, retirada definitiva del login legacy y autorizacion del resto de API.

## Crear una cuenta local propia de administrador

Desde la raiz del repositorio, ejecutar un unico comando:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\keycloak\create-local-admin.ps1
```

Pide el usuario y despues la contrasena con Read-Host -AsSecureString. Si la
cuenta existe, avisa sin pedir ni modificar su contrasena, estado o roles.
La contrasena solo pasa por memoria y stdin privado a Node: no se usa en
argumentos, salida, historial, variables de entorno o archivos. No se guarda
una copia en .env.keycloak. El script usa las credenciales bootstrap ya existentes
y la instancia local actual mediante el mismo connectAdmin de configure-angular.cjs.

Crea la cuenta habilitada, asigna solo el rol realm ADMINISTRADOR de la aplicacion
(no permisos de administracion global de Keycloak) y verifica ambos. Comprueba
que registrationAllowed siga false sin editar el realm. Ante un conflicto de
creacion, no altera la cuenta existente. Si falla la asignacion o verificacion,
retira solo la cuenta cuyo ID devolvio su propia creacion; no modifica otras.
No cambia contenedores ni volumenes.

Referencia: [Keycloak Admin REST API](https://www.keycloak.org/docs-api/26.6.4/rest-api/).

## Interfaz React de Control de Accesos

Cliente publico biblioteca-control-accesos, Authorization Code + PKCE S256,
retorno y logout http://localhost:4300/. Configurarlo en el realm existente con
node keycloak/configure-access-web.cjs. React solo permite operar con OPERADOR;
no cambia cuentas ni roles. Angular permanece en :4200 con GraphQL PostgreSQL
en :8082 y la emision QR REST de NestJS en :3001. Ver control-accesos-web/README.md
para despliegue, pruebas con camara simulada y pendientes de camara fisica.
# Cliente de la raíz single-spa

## Cuenta local OPERADOR

Desde la raiz del repositorio:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\keycloak\create-local-operator.ps1
```

Reutiliza el creador existente, pide usuario y contrasena oculta y transmite la
contrasena solo por stdin privado. No guarda contrasenas ni modifica cuentas
existentes. Verifica cuenta activa, OPERADOR efectivo y ausencia de ADMINISTRADOR;
conserva los roles tecnicos predeterminados de Keycloak. Comprueba registro publico
desactivado sin editar el realm. Si falla la verificacion, retira solo su propia
cuenta recien creada. La configuracion del creador ADMINISTRADOR permanece disponible.


`node keycloak/configure-shell.cjs` actualiza únicamente `biblioteca-shell` en el
realm existente: cliente público, Code + PKCE S256, URLs de retorno en 9000 y
scope de los roles ADMINISTRADOR/OPERADOR. No modifica cuentas y verifica que el
registro público siga desactivado. La raíz comparte su sesión en memoria con los
tres módulos; ver `biblioteca-shell/README.md`.
