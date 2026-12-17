# Reemplazo de QR: SAGA orquestada

NestJS es el coordinador durable (MongoDB qr_sagas). Spring Boot en 8082 es el
participante autenticado sobre PostgreSQL. No hay JWT guardados ni transaccion
distribuida entre ambas bases. Se reutiliza el replica set local existente.

| Estado Mongo | QR anterior | Estado PostgreSQL |
|---|---|---|
| PREPARED | vigente | ausente o PENDING si se perdio respuesta |
| PG_REGISTERED | vigente | PENDING |
| ACTIVATED | invalidado, nuevo activo aun sin entregar | PENDING o CONFIRMED |
| COMPLETED | invalidado, nuevo entregable | CONFIRMED |
| COMPENSATING | vigente | cancelacion por resolver |
| CANCELLED | vigente, candidato descartado | CANCELLED |

La emision inicial tambien tiene sagaId y replay, pero no requiere registro de
reemplazo en PostgreSQL. Puede emitirse QR de un miembro existente deshabilitado;
la habilitacion se sigue comprobando al ingresar, no al emitir.

## Contrato

`POST /miembros/:miembroId/qr` (ADMINISTRADOR) acepta `{sagaId}` UUID v4.
Sin ID genera uno para compatibilidad; los clientes que necesiten recuperacion
deben enviarlo antes del primer intento. Respuesta 201 solo en COMPLETED:
`{miembroId, sagaId, estado, qrCode}`. Antes de confirmar no se devuelve qrCode.
503 incluye sagaId y estado para reintentar; 409 CANCELLED es terminal.
`GET /miembros/:miembroId/qr/sagas/:sagaId` consulta estado, sin QR ni hashes.
Reutilizar el ID para otro miembro es 409. Un ID ya reemplazado por una SAGA
posterior no entrega su QR revocado. Todos estos endpoints exigen ADMINISTRADOR.

Spring Boot ofrece GET/PUT `/api/qr-replacements/:sagaId`, POST con sufijo `/cancel`
y `/confirm`. Las escrituras llevan `{miembroId}` y el bearer del administrador.
La PK saga_id y el bloqueo de fila hacen idempotentes las transiciones. Cancelar
antes de prepare crea una marca CANCELLED que impide preparar tarde ese mismo ID.
No almacena QR, hashes ni datos personales; solo IDs, estado y fechas.
Solo se carga con perfiles postgres-test y keycloak; no agrega tablas al MySQL
legacy. V3 es aditiva, con Flyway y ddl-auto=validate; semillas desactivadas.

## Persistencia y recuperacion

Mongo prepara una SAGA con hash nuevo y hash anterior, sin cambiar miembro_qr.
Un indice parcial unico bloquea otro reemplazo pendiente del mismo miembro.
Tras confirmar el registro PG, una transaccion Mongo cambia el hash activo y
marca ACTIVATED. Despues confirma PG y marca COMPLETED, liberando el bloqueo.
La activacion es el punto de no retorno: nunca se compensa a partir de ACTIVATED.
CAS y la transaccion protegen el cruce entre activacion y compensacion concurrentes.

Solo un fallo definitivo anterior a activacion inicia COMPENSATING. Ante timeout
o respuesta perdida se consulta primero PG; si no se puede conocer su estado,
la SAGA queda pendiente y no se compensa por suposicion. Una cancelacion confirmada
en PG permite borrar el candidato y terminar CANCELLED. Fallos transitorios
de Mongo, red o sesion conservan la etapa para el siguiente intento autenticado.

El QR se deriva mediante HMAC-SHA256 con una clave aleatoria de 32 bytes generada
por scripts/init-local.cjs en QR_SAGA_SECRET, dentro de .env.control-accesos ignorado.
Solo los hashes se guardan en MongoDB. La derivacion permite recuperar el mismo
QR tras reinicio sin almacenar su valor plano. Conservar y respaldar esa clave:
no rotarla arbitrariamente mientras existan SAGA recuperables. No se imprime.

La recuperacion es por POST autenticado con el mismo sagaId; no hay un trabajador
con credenciales de administrador persistidas. Tras reiniciar, un administrador
reintenta (con JWT renovado si hace falta). Angular conserva sagaId por miembro
y destino en localStorage mientras falte respuesta definitiva, incluso al recargar.
No conserva QR ni tokens. Un resultado incierto muestra error y permite reintentar
la misma operacion mediante el boton existente y su confirmacion.

## Pruebas

`npm test --prefix control-accesos` incluye la maquina de estados con fallos de
prepare/confirm/compensacion y activacion concurrente. Para infraestructura real:

```powershell
node control-accesos/scripts/qr-saga-smoke.cjs
node keycloak/run-browser-tests.cjs qr-saga.spec.ts
```

El smoke inyecta fallos en un coordinador de prueba por stdin dentro del contenedor:
usa Mongo y HTTP/PostgreSQL reales y oculta deliberadamente respuestas posteriores
al commit. No existe parametro HTTP ni variable de produccion que provoque fallos.
Prueba exito, compensacion, QR anterior funcional, dos reinicios de Nest, replays,
concurrencia, cancelacion anticipada y permisos. Restaura y retira solo fixtures
terminales; ante una SAGA inconclusa conserva el fixture para recuperacion.
El test de navegador pierde la respuesta Nest, recarga Angular y comprueba el
mismo ID/QR y una unica fila PG. No se imprimen QR, tokens ni credenciales.

La copia previa de PostgreSQL se genero como /tmp/pre-qr-saga.dump dentro del
contenedor de base, sin recrear volumenes. No sustituye una politica de backups.
