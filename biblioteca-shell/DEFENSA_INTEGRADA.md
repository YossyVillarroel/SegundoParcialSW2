# Defensa integrada — 2 minutos 45 segundos

Portal: **http://localhost:9000**. Rama `desarrollo`. Preparar dos sesiones
aisladas de navegador: ADMINISTRADOR y OPERADOR. La prueba automatizada crea
su propio miembro, emite el QR y retira sus datos al terminar; las cuentas de
prueba existentes se conservan. El informe agregado está en
`INTEGRATED_RESULTS.json`, sin contraseñas, tokens, QR ni datos personales.

Resultado ejecutado: recorrido integrado aprobado en 31,2 s, además de las
pruebas existentes de paridad CNN y presentación K-Means simulada. La fuente
pasó de **31 a 32** visitas válidas durante la prueba; **K permaneció en 4**,
con silhouette **0,635755** al incluir el fixture. La ocupación fue
**1 → 2 → 1**. Tras limpiar se restableció exactamente el contenido inicial
de DynamoDB, MongoDB y miembros/usuarios. Se corrigió el verificador de fechas
nulas en mongosh y su expectativa de egreso HTTP 200; el recorrido afectado
se repitió completo con éxito, sin cambios funcionales en los servicios.

## Guion para presentar

**0:00–0:40 · `/administracion`, ADMINISTRADOR**

«Este es el módulo de gestión. Un miembro nuevo comienza deshabilitado.
Habilito al miembro temporal y recargo para comprobar la persistencia.
En Network, la petición del portal va a
`http://localhost:9000/api/gestion/graphql`; el proxy la lleva al mismo
backend PostgreSQL publicado en `http://localhost:8082/graphql`.
La mutación se llama `cambiarHabilitacionMiembro`.
Con OPERADOR se puede consultar el listado. Una llamada directa a esa
mutación recibe un error GraphQL y el estado del miembro se conserva.
Finalmente emito su QR desde Angular.»

Mostrar: fila habilitada tras recarga, nombre de la mutación en el cuerpo
de la petición y rechazo de la sesión OPERADOR. Un rechazo GraphQL puede
tener HTTP 200 con `errors`; comprobar también que el estado no cambió.
Mantener cerradas las secciones de headers/tokens al presentar Network.

**0:40–1:55 · `/accesos`, OPERADOR**

«La pantalla se carga primero con conexión. La cámara de esta demostración
es simulada: presenta el mismo QR nítido y después con desenfoque y poca luz.
La CNN indica captura apta o no apta en el propio navegador y sigue
funcionando sin red. Su salida orienta al operador; NestJS verifica la
habilitación con Spring Boot al confirmar el acceso.
Desconecto, leo el QR apto y aparece Pendiente. Recargo sin red y la cola
permanece en IndexedDB con el mismo operationId.
Al reconectar simulo además que se pierde una respuesta después de que el
servidor haya guardado el ingreso. El reintento conserva ese ID y obtiene
el resultado previo: hay una sola visita y un solo evento de ingreso.
Registro el egreso y verifico que cierra esa misma visita.»

Mostrar: guía apta/no apta, Pendiente antes/después de recarga, Confirmado
al recuperar sesión/conexión y respuesta del egreso con el mismo `id`.
La prueba compara los documentos y eventos; no se limita al mensaje visual.

**1:55–2:35 · `/analitica`, OPERADOR**

«La ocupación sube en uno con el ingreso y vuelve al valor inicial tras el
egreso. El consumidor conserva ambas marcas de tiempo en DynamoDB.
K-Means empareja por visitaId y recibe exactamente una fila válida de la
visita temporal cerrada. Vue muestra el nuevo total y las estadísticas por
grupo: cantidad, días y franjas horarias frecuentes y duración mediana.
Se usan día y hora cíclicos en America/La_Paz y duración escalada.
K se elige por silhouette; una visita adicional puede conservar el mismo K.»

Mostrar: conteo de ocupación inicial restaurado, total de visitas válidas
incrementado en uno y tarjetas de grupos. El informe guarda K y score
observados durante esta ejecución; el fixture ya no aparece después de limpiar.

**2:35–2:45 · Alcance y cierre**

«La CNN se evaluó con 288 imágenes sintéticas: matriz 144/0/0/144,
precisión y recall del 100 % para esas transformaciones. Falta cámara real.
K-Means sobre la fuente histórica y sobre 54 visitas simuladas son pruebas
distintas. La demo simulada se identifica y se retira. Al limpiar, las
huellas del histórico permanecen iguales.»

## Qué datos respaldan cada afirmación

| Evidencia | Alcance |
|---|---|
| Cámara de la prueba integrada | Stream de canvas simulado; QR temporal emitido por Angular; degradación con blur y brillo. No se probó cámara física. |
| CNN, `control-accesos-web/ml/metrics.json` | 288 imágenes de prueba sintéticas, 24 QR de origen sin solapamiento con entrenamiento/validación. Matriz `[[144,0],[0,144]]` en orden no apta/apta; precisión/recall/accuracy 100 %. No generalizar a fotos reales. |
| CNN, `control-accesos-web/ml/browser-metrics.json` | Misma entrada Python/Chrome, error de píxeles 0 y diferencia máxima de probabilidad 2,3842×10⁻⁷. |
| K-Means, fuente existente | Eventos confirmados de DynamoDB; puede incluir fixtures históricos sin procedencia identificable. Antes de esta prueba había 31 visitas válidas, K=4, silhouette 0,660005. Usar el informe integrado para el resultado con la visita temporal. |
| K-Means, `analitica-reportes/clustering/simulated-metrics.json` | 54 visitas sintéticas en memoria con tres patrones conocidos, K=3 y silhouette 0,987830. La prueba de presentación intercepta solo esa respuesta en el navegador; no ingiere esas 54 visitas en DynamoDB. |
| Limpieza integrada | Espera confirmación del Outbox y consumo, elimina solo los dos eventos/VISIT de la visita temporal, su visita/recibos/QR/SAGA en Mongo y el miembro/usuario de Spring. Compara huellas de DynamoDB y cuatro colecciones Mongo, y listado/conteo de miembros/usuarios con el inicio. No purga colas ni histórico. |

## Código para señalar durante la defensa

| Parte | Archivos |
|---|---|
| Angular: habilitación y emisión QR | `biblioteca-front/src/app/components/miembros/miembros.component.ts`, su HTML y `src/app/services/access-control.service.ts` |
| GraphQL y autorización en Spring | `biblio_back/src/main/resources/graphql/schema.graphqls`, `src/main/java/com/biblioteca/graphql/resolver/MiembroResolver.java`, `domain/service/MiembroService.java`, `config/HabilitacionAuthorization.java` |
| Endpoint real del portal | `biblioteca-front/src/environments/environment.single-spa.ts`, `biblioteca-shell/nginx.conf` |
| React: lectura y cola offline | `control-accesos-web/src/App.tsx`, `src/offline.ts`, `biblioteca-shell/sw-template.js` |
| CNN: inferencia y entrenamiento | `control-accesos-web/src/QualityGuide.tsx`, `src/quality.ts`, `ml/train.py`, `ml/README.md` |
| Nest: operación idempotente y Outbox | `control-accesos/src/adapters/in/rest/access.controller.ts`, `adapters/out/mongo/visit.repository.ts`, `application/outbox.ts` |
| Fuente analítica y K-Means | `analitica-reportes/app/Services/EventStore.php`, `VisitPatterns.php`, `clustering/analyze.py`, `clustering/README.md` |
| Vue: ocupación y grupos | `analitica-web/src/main.js`, `src/VisitPatterns.js` |
| Recorrido integrado y limpieza | `biblioteca-front/e2e/integrated-defense.spec.ts`, `e2e/helpers/integrated-analytics.php` (solo CLI, sin ruta pública) |

## Repetir desde PowerShell en la raíz

Con los servicios actuales funcionando, ejecutar el recorrido integrado y las
pruebas existentes de paridad CNN y patrones simulados:

```powershell
node keycloak/run-browser-tests.cjs integrated-defense.spec.ts qr-quality.spec.ts visit-patterns.spec.ts --grep 'integrada:|Python y navegador|patrones simulados'
```

Solo el recorrido completo (por ejemplo, tras corregir un fallo de ese recorrido):

```powershell
node keycloak/run-browser-tests.cjs integrated-defense.spec.ts
```

Para observar las pantallas automatizadas en Chrome local:

```powershell
node keycloak/run-browser-tests.cjs integrated-defense.spec.ts --headed
```

La desconexión se simula con `context.setOffline(true)` de Playwright, sin
detener Docker. El miembro y las operaciones de esta prueba son temporales;
el informe mantiene solo evidencias agregadas. No queda un QR reutilizable.
Las cuentas de prueba se leen de la configuración local ignorada, sin escribir
contraseñas en comandos, logs ni el guion.

Pendientes: cámara física y capturas reales para la CNN; clasificar los
fixtures históricos de analítica; validar con la biblioteca el máximo de 24 h
usado para filtrar duración. Estos puntos limitan las conclusiones del modelo,
pero no bloquean el recorrido integrado local.
