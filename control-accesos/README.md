# Control de Accesos: flujo QR

Servicio independiente NestJS + REST + MongoDB con arquitectura hexagonal.
El QR es contenido opaco para codificar como imagen en clientes futuros; este
paso no genera PNG ni integra React o Flutter. Spring/Angular no se modifican.

## Endpoints en http://localhost:3001

| Metodo y ruta | Rol Keycloak | Entrada | Resultado |
|---|---|---|---|
| POST /miembros/:miembroId/qr | ADMINISTRADOR | ID en ruta, sin cuerpo requerido | 201: {miembroId, qrCode} |
| POST /accesos/ingreso | OPERADOR | {"qrCode":"codigo_opaco_emitido"} | 201: visita abierta |
| POST /accesos/egreso | OPERADOR | {"qrCode":"codigo_opaco_emitido"} | 200: misma visita cerrada |
| GET /health | Publico | Ninguna | Estado de MongoDB |

Ingreso y egreso NO aceptan miembroId como entrada publica: un cuerpo con ese
campo, solo o junto a qrCode, da 400. qrCode es obligatorio y debe tener el
formato opaco de 43 caracteres base64url. No se acepta identidad del operador,
estado, fechas ni otros campos. El miembro se obtiene del hash en MongoDB.

La emision genera 32 bytes aleatorios criptograficos sin datos personales.
El codigo plano se devuelve una sola vez con Cache-Control: no-store. No se
persiste ni se imprime; MongoDB guarda SHA-256 y metadatos de auditoria en
miembro_qr. No existe un endpoint para recuperar el codigo. La coleccion tiene
_id unico por miembro y un indice unico qr_hash_unico. Cada emision reemplaza
atomicamente el hash vigente, sin guardar credenciales anteriores. Si hay
emisiones simultaneas, el ultimo reemplazo determina el unico codigo vigente.

Se comprueba que el miembro exista mediante GraphQL autenticado antes de emitir;
se permite emitir aunque este deshabilitado. Si GraphQL falla, no se reemplaza
el hash anterior. OPERADOR no puede emitir ni reemplazar un QR: 403.

Un QR desconocido o reemplazado da el mismo 404 en ingreso y egreso, sin crear
ni cerrar visitas. La sustitucion del QR no cierra una visita abierta: el nuevo
QR resuelve el mismo miembro y permite cerrar esa visita. No hay cache de QR.

Los POST validan firma RS256, emisor, audiencia, tiempos y el rol requerido de
Keycloak. El realm biblioteca, los clientes y sus roles existentes no cambian.
El subject se usa para auditoria cuando existe; los tokens locales que lo omiten
usan sesion:<sid> firmado. Los tokens Bearer no se persisten ni se imprimen.

## Reglas conservadas

Ingreso consulta miembro(id) {id habilitado} en Spring/PostgreSQL por GraphQL,
reenviando el token validado del operador. Deshabilitado da 403. Transporte,
HTTP, errores GraphQL o datos invalidos dan 503 sin insertar; timeout 3 segundos.

MongoDB mantiene una_visita_abierta_por_miembro, indice unique sobre miembroId
con partialFilterExpression {abierta:true}. Se verifica antes de abrir HTTP.
Un ingreso repetido da 409 y deja abierta la visita original: no alterna entre
ingreso y egreso. Solicitudes simultaneas tampoco pueden abrir dos visitas.

Egreso resuelve el QR vigente y usa findOneAndUpdate sobre miembroId y abierta:true.
No consulta habilitacion ni GraphQL, por lo que puede cerrar despues de deshabilitar
al miembro o durante una caida de Spring. Sin visita abierta da 409.

## Arquitectura

- domain/: visita y errores, sin Nest, HTTP ni MongoDB.
- application/: puertos, casos de uso por ID internos y casos de uso QR publicos.
- adapters/in/rest/: DTO, controladores, guards y errores HTTP.
- adapters/out/graphql/: consulta autenticada de miembros.
- adapters/out/mongo/: visitas y credencial QR vigente.
- adapters/out/crypto/: generacion aleatoria y hashing.
- app.module.ts: composicion de adaptadores y casos de uso.

## Compose separado

Requiere Keycloak y biblio-back-postgres-test existentes. Desde la raiz:

```powershell
node control-accesos/scripts/init-local.cjs
docker compose --env-file .env.control-accesos -f docker-compose.access-control.yml build control-accesos
docker compose --env-file .env.control-accesos -f docker-compose.access-control.yml up -d
```

Las claves de MongoDB quedan en .env.control-accesos ignorado, sin sobrescribirlas
ni imprimirlas. El servicio usa una red privada y un volumen propios; MongoDB no
publica su puerto al host. No se reconstruyen ni reinician los servicios existentes
ni se borran volumenes. La nueva coleccion QR se crea al inicializar su indice;
no requiere borrar visitas o migrar PostgreSQL. No usar down -v.

## Pruebas

npm test desde control-accesos ejecuta las pruebas unitarias (tambien en el build).
Para probar HTTP/MongoDB reales desde la raiz:

```powershell
docker compose --env-file .env.control-accesos -f docker-compose.access-control.yml --profile test up -d --no-deps graphql-failure-test
node control-accesos/scripts/smoke.cjs
docker compose --env-file .env.control-accesos -f docker-compose.access-control.yml --profile test rm --stop --force graphql-failure-test
```

La instancia temporal :3002 usa la misma imagen y MongoDB, con un destino GraphQL
inaccesible. Las pruebas verifican emision ADMINISTRADOR, rechazo OPERADOR, codigo
aleatorio almacenado solo como hash, QR desconocido/reemplazado, contrato sin ID,
ingreso/egreso valido, ingreso repetido sin cierre, reemplazo con visita abierta,
concurrencia, deshabilitado, sin sesion y GraphQL caido. Se restauran y verifican
los estados antes de retirar exclusivamente los fixtures, sus QR y visitas. No
se imprimen codigos, tokens ni contrasenas. Se conserva el resto de registros.

Referencias: [atomicidad MongoDB](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)
y [indices parciales](https://www.mongodb.com/docs/manual/core/index-partial/).

## Interfaces web

Angular :4200 emite QR desde Miembros solo para ADMINISTRADOR, con confirmacion
antes de emitir o reemplazar. React :4300 registra ingreso/egreso para OPERADOR
leyendo camara. NestJS habilita CORS exclusivamente para esos dos origenes locales.
Ver control-accesos-web/README.md. single-spa y Flutter siguen fuera de este paso.

## Productor RabbitMQ y outbox

Cada visita contiene como máximo dos eventos outbox embebidos. Insertar el ingreso
o cerrar la visita junto con añadir su evento es una única escritura atómica,
con journal confirmado. Funciona en Mongo standalone sin recrear volúmenes.
Las visitas anteriores sin outbox siguen siendo compatibles; no se inventan eventos
históricos. Rechazos no escriben eventos. No modificar visitas directamente ni
eliminarlas mientras tengan eventos pendientes.

Evento JSON: `{eventId, tipo, visitaId, fecha}`; eventId UUID estable, tipo
IngresoConfirmado/EgresoConfirmado y fecha ISO UTC idéntica al movimiento guardado.
No incluye miembro, operador, QR ni información personal. `sentAt` es solo metadato
interno del outbox, nunca parte del mensaje. Se conserva después de publicar.

Exchange durable topic `accesos.eventos`, claves `accesos.ingreso`/`accesos.egreso`,
cola durable `accesos.eventos.pendientes` enlazada a `accesos.*`, mensajes persistentes
y mandatory. El productor espera publisher confirms y rechaza devoluciones sin ruta;
solo después actualiza sentAt. Cada segundo reintenta pendientes, incluso tras reinicio.
Entrega al menos una vez: una confirmación perdida o fallo al guardar sentAt puede
duplicar el mensaje; el futuro consumidor debe deduplicar por eventId.
La cola conserva mensajes sin consumidor; no tiene TTL ni descarte configurados.

`node control-accesos/scripts/init-local.cjs` añade credenciales locales faltantes
sin rotar las existentes. RabbitMQ no publica puertos al host y usa un volumen nuevo.
Arrancar solo los servicios de este paso:

```powershell
docker compose --env-file .env.control-accesos -f docker-compose.access-control.yml up -d --build --no-deps rabbitmq control-accesos
node control-accesos/scripts/outbox-smoke.cjs
```

El smoke usa un miembro temporal, comprueba mensajes reales sin consumirlos y
detiene/arranca solo RabbitMQ para probar recuperación, incluso reiniciando NestJS.
Restaura estado y elimina solo el fixture tras enviar sus eventos; no purga la cola.
No hay consumidor Laravel, DynamoDB ni Vue en este bloque.

Referencias: [MongoDB escritura atómica por documento](https://www.mongodb.com/docs/manual/core/transactions/)
y [RabbitMQ confirms y reentrega](https://www.rabbitmq.com/docs/reliability).

## Idempotencia para accesos offline

Ingreso/egreso aceptan `operationId` UUID v4 junto con qrCode; es opcional para
mantener clientes anteriores. Con operationId se exige un token con sub estable
(el cliente biblioteca-shell incluye scope basic). La huella SHA-256 cubre QR,
operacion y cuenta; nunca se guarda el QR plano en MongoDB.
La coleccion operaciones conserva resultado o rechazo de negocio por ID global
unico, en una transaccion con la visita y su outbox. Un replay retorna la misma
respuesta original, aunque la visita haya cambiado o se haya reemplazado el QR.
Reutilizar el ID para otra cuenta, QR o tipo devuelve 409 sin efectos. Errores
transitorios (GraphQL/Mongo) no se guardan como rechazo definitivo.

MongoDB usa replica set de un miembro access-rs para transacciones multi-documento,
con el mismo volumen de datos y un nuevo volumen privado para el keyfile generado
en el contenedor. mongo-rs-init solo inicializa si falta; nunca reconfigura ni
borra una base existente. La copia previa queda ignorada en .local-backups/.
Los recibos no tienen TTL: borrarlos permitiria volver a ejecutar IDs antiguos.
