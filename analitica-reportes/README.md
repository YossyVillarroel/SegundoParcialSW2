# Analítica y Reportes

Laravel 12, PHP 8.3, DynamoDB Local y consumidor AMQP con confirmación manual.
API: `GET http://localhost:8003/ocupacion` → `{"ocupacion":0}`.
Exige un access token Keycloak del realm biblioteca, audience biblioteca-backend,
firma RS256 válida, vigencia y rol ADMINISTRADOR u OPERADOR. Sin token devuelve 401;
sin rol 403. Fallo de DynamoDB devuelve 503 y nunca un cero ficticio.
No hay login alternativo, sesiones SQL ni registros de tokens o cuerpos de eventos.

## Ejecución local

```powershell
docker compose --env-file .env.control-accesos -f docker-compose.analytics.yml up -d --build
node analitica-reportes/scripts/smoke.cjs
```

Reutiliza credenciales ignoradas de RabbitMQ y sus redes existentes. No cambia el
productor, la cola ni sus bindings. DynamoDB no publica puertos, usa un volumen
nuevo y claves ficticias locales. No conecta con AWS. La inicialización crea la
tabla solo si falta. Nunca usar `down -v` ni purgar la cola.

## Proyección e idempotencia

Tabla biblioteca_accesos, clave string pk:

- `EVENT#<eventId>`: recibo permanente con los cuatro campos originales.
- `VISIT#<visitaId>`: marcas booleanas permanentes `ingreso` y `egreso`.

TransactWriteItems inserta el recibo con condición de inexistencia y actualiza la
visita de forma atómica. Si ya existe, una lectura fuerte verifica que el contenido
sea idéntico antes de aceptar el duplicado. IDs reutilizados con otro contenido no
se confirman. La deduplicación no usa una ventana temporal ni TTL.
La ocupación cuenta visitas con ingreso y sin egreso; nunca decrementa un contador.
Egreso primero deja una marca que un ingreso posterior no puede borrar. Eventos
duplicados o concurrentes no abren visitas adicionales ni producen valores negativos.

La consulta usa Scan paginado con ConsistentRead; suficiente para el entorno local.
Un scan de varias páginas no representa un snapshot global bajo movimientos
concurrentes; un contador/proyección especializada para gran escala queda pendiente.

El consumidor usa prefetch=1 y ACK solo tras guardar o comprobar duplicado en
DynamoDB. Ante fallo, NACK con requeue y espera; al reiniciar se recupera lo no
confirmado. Eventos inválidos se conservan para revisión (no se descartan, no hay
DLQ en este bloque); pueden retrasar la cola y deben investigarse si aparecen.
SIGTERM detiene el bucle y cierra la conexión. No se imprimen cuerpos ni secretos.

El smoke verifica ambos roles, sin sesión, movimientos NestJS reales con miembro
temporal, duplicado, egreso antes del ingreso, almacenamiento caído y reinicio del
consumidor. Restaura/elimina exclusivamente fixtures; conserva los recibos de sus
eventos como comprobante y deja todas sus visitas cerradas. No purga mensajes.

No se implementan Vue, single-spa ni DynamoDB AWS.

Referencias: [transacciones DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html),
[ACK manual php-amqplib](https://github.com/php-amqplib/php-amqplib),
[Laravel 12](https://laravel.com/docs/12.x).
