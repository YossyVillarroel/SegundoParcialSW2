# PostgreSQL de prueba para Gestion Empresarial

Proyecto Compose independiente biblioteca-ge-postgres-test. No incluye Angular,
MySQL ni Keycloak; reutiliza solo la red del Keycloak existente. Puertos locales:
PostgreSQL :5433 y Spring Boot + GraphQL :8082. Angular conserva :4200 y GraphQL
MySQL :8081; no se modifica su URL ni se reconstruyen sus servicios.

El repositorio aun contiene el dominio heredado de biblioteca: el escaneo de
BibliotecaApplication carga Usuario, Miembro, Libro, Prestamo y AccesoBiblioteca.
No se inventan entidades empresariales nuevas en este paso. Las cinco entidades
tienen tabla y claves foraneas en las migraciones PostgreSQL de este perfil.

## Inicializacion desde vacio

```powershell
node postgres-test/init-local.cjs
docker compose --env-file .env.postgres-test -f docker-compose.postgres-test.yml build backend-postgres-test
docker compose --env-file .env.postgres-test -f docker-compose.postgres-test.yml up -d
```

El inicializador necesita Docker y Keycloak existente para resolver su red.
Genera claves aleatorias en .env.postgres-test (ignorado), sin imprimirlas ni
sobrescribir configuracion existente. La plantilla .env.example no tiene claves.
El nuevo volumen postgres_test_data pertenece solo a este proyecto. No se usa el
PostgreSQL de KPIs ni se cambian o eliminan volumenes previos. No usar down -v.

Perfiles efectivos: prod,keycloak,postgres-test, en ese orden. El ultimo cambia
el driver/dialecto y activa Flyway, manteniendo ddl-auto=validate y semillas
SQL desactivadas. defer-datasource-initialization=false permite que Flyway migre
antes de validar JPA. Flyway permanece desactivado en el modo MySQL existente.

Migraciones versionadas en biblio_back/src/main/resources/db/migration/postgresql:

- V1__usuarios_y_miembros.sql: cuentas, fichas, relacion uno a uno y habilitado
  booleano NOT NULL con valor inicial false.
- V2__modulos_heredados.sql: libros, prestamos y accesos, con relaciones e indices.

No hay baseline automatico ni clean habilitado. Un reinicio verifica el historial
y los checksums sin recrear el esquema. No editar migraciones ya aplicadas;
los cambios posteriores deben recibir una nueva version. No se usan scripts
MySQL ni data.sql como inicializadores PostgreSQL.

## Copia de los datos de prueba

Una vez que el backend :8082 haya arrancado y migrado una base vacia:

```powershell
node postgres-test/copy-mysql.cjs
node postgres-test/test-postgres.cjs
node postgres-test/verify-restart.cjs
```

Los scripts requieren Docker; test-postgres tambien lee las cuentas de prueba
del .env.keycloak existente sin imprimir sus valores.

La copia lee MySQL con snapshot consistente y READ ONLY, sin escribir en el
origen. Transfiere las cinco tablas en memoria, con IDs, hashes de contrasenas,
fechas, booleanos y relaciones. No genera dumps ni datos personales en Git.
Rechaza un destino que contenga filas: no borra, trunca ni sobreescribe datos.
La importacion PostgreSQL es transaccional y respeta claves foraneas. Ajusta las
secuencias identity tras copiar IDs explicitos. Compara fingerprints del contenido
completo y conteos/vinculos/estados; solo imprime resultados agregados.

Para verificar de nuevo sin importar: node postgres-test/copy-mysql.cjs --verify-only.
No repetir la copia sobre esta base ya poblada. Para otra prueba desde vacio,
preparar explicitamente un destino nuevo; no borrar el volumen actual. El script
esta acotado a los nombres de contenedor locales de este proyecto y al MySQL
biblioteca-mysql. Si hay escrituras concurrentes en MySQL, la comprobacion final
puede fallar y requiere revision; no debe forzarse la copia ni bloquear Angular.

## Verificacion y permisos

test-postgres.cjs compara el snapshot completo de ambos motores, verifica las
cinco entidades y el historial V1/V2, consulta todos los modulos por GraphQL,
y crea un miembro ficticio solo en PostgreSQL. Comprueba las nuevas identidades
y el vinculo a su cuenta, ADMINISTRADOR habilita/deshabilita, OPERADOR y sin token
son rechazados sin cambiar ninguna fila. Elimina el fixture y confirma que los
datos copiados quedan iguales y MySQL sigue intacto.

Se mantienen el realm biblioteca, la audiencia biblioteca-backend y los roles
existentes. No se modifican clientes, cuentas ni configuracion de Keycloak.
La validacion de firma/emisor/audiencia y la autorizacion son las del backend
Keycloak actual. Este paso no cambia el login ni la URL de Angular.

## Alcance

Prueba local de compatibilidad, no corte definitivo de MySQL a PostgreSQL.
El almacenamiento PostgreSQL de pruebas y la autenticacion Keycloak local deben
endurecerse antes de produccion. Los datos copiados conservan hashes de cuentas
legacy: su presencia no habilita el JWT antiguo en el modo Keycloak.

Referencias: [Spring Boot: inicializacion de datos](https://docs.spring.io/spring-boot/docs/3.2.9/reference/html/howto.html#howto.data-initialization) y [PostgreSQL: secuencias](https://www.postgresql.org/docs/16/functions-sequence.html).
