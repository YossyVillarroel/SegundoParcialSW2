# Fase 3: patrones anónimos de visitas cerradas

Portal: http://localhost:9000/analitica. `GET /patrones-visitas` en Laravel
8003, o `/api/analitica/patrones-visitas` en el portal. Reutiliza el middleware
Keycloak del módulo: ADMINISTRADOR y OPERADOR; sin sesión devuelve 401.
El endpoint de ocupación y el consumidor no cambian.

## Fuente y limpieza

Se leen exclusivamente registros `EVENT#` de DynamoDB `biblioteca_accesos`.
Cada evento conserva `eventId`, `visitaId`, `tipo` y `fecha`, a diferencia de
los indicadores booleanos de `VISIT#` usados para ocupación. La lectura usa
Scan paginado con consistencia fuerte por registro, proyectando esos cuatro
campos. No consulta personas, usuarios, QR ni MongoDB. No modifica la fuente.

Python agrupa por `visitaId`, independientemente del orden de llegada:

- Reentrega idéntica del mismo `eventId`: se ignora la copia.
- Un `eventId` con contenido diferente: se excluyen todas las visitas afectadas.
- Más de un ingreso o egreso distinto para la misma visita: visita duplicada,
  se excluye completa en vez de elegir arbitrariamente una marca.
- Falta ingreso o egreso: abierta/incompleta, excluida.
- Fecha inválida o sin zona horaria, duración no positiva o superior a 24 h:
  excluida. El máximo de 24 h es una política conservadora de este análisis
  (`MAX_MINUTES`), no una nueva regla operativa; debe validarse con la biblioteca.

La duración se calcula entre instantes UTC; día de la semana y hora del ingreso
se convierten con `zoneinfo.ZoneInfo('America/La_Paz')`. La respuesta contiene
solo conteos, estadísticas y métricas: ningún identificador individual.

La base local conserva fixtures de pruebas anteriores sin un marcador de
procedencia. No se puede afirmar que estos sean datos de uso real: Vue muestra
esa advertencia. Esta fase no borra ni intenta adivinar su origen.

## Algoritmo y selección de K

Python/scikit-learn 1.6.1, dependencias fijadas en `requirements.txt`, semilla
`20261112`, `n_init=20`, algoritmo Lloyd y un hilo. Se ordenan las visitas por
ID antes de formar la matriz, para que cambiar el orden de eventos no cambie
el resultado.

Variables: `sin/cos(2π × día/7)`, `sin/cos(2π × hora/24)` y
`StandardScaler(log1p(duración_en_minutos))`. No se escalan por separado los
senos y cosenos, para conservar la geometría de los círculos. La transformación
logarítmica reduce el dominio de las duraciones grandes.

Se requieren al menos **12 visitas válidas** y **3 combinaciones distintas**
(comparadas con tolerancia de 10 decimales en la matriz de características).
Se prueban K desde 2 hasta `min(6, n // 4, distintos - 1)`. Solo se admiten
particiones con al menos tres visitas por grupo. Se elige el mayor silhouette
euclídeo; en empate, el K menor. Se informan los candidatos aceptados. Si no
existe candidato, se devuelve `estado: datos_insuficientes`, K y score nulos.

Silhouette usa todas las visitas hasta 2.000; por encima, una muestra de 2.000
con semilla fija. No es una métrica supervisada ni demuestra causalidad o
utilidad predictiva. Los grupos se recalculan: su número no es una identidad
persistente de segmento.

Por grupo se muestran cantidad, los tres días y franjas horarias de ingreso
más frecuentes (con conteos) y mediana de duración en minutos. Los horarios
son intervalos locales de una hora. Vue tiene carga, insuficientes y error
independientes de la ocupación, botón de actualización y refresco cada minuto.

## Resultados ejecutados

- **Fuente existente:** 31 visitas válidas; 1 abierta/incompleta y 3 duplicadas
  excluidas. K=4, silhouette **0,660005**. Candidatos aceptados:
  K=2 → 0,441018; K=3 → 0,523945; K=4 → 0,660005. Los otros candidatos no
  cumplen el mínimo de tres visitas por grupo. Grupos de 12, 8, 6 y 5 visitas.
  Estos resultados incluyen potencialmente pruebas históricas, no se presentan
  como patrones de visitantes reales. Ver `observed-metrics.json`.
- **Simulación conocida:** 54 visitas, 18 lunes 08 h/~30 min, 18 miércoles
  14 h/~90 min y 18 sábados 20 h/~180 min, con pequeña variación reproducible.
  K seleccionado **3**, silhouette **0,987830**. Ver `simulated-metrics.json`.
- **8 pruebas Python pasaron:** patrones conocidos, orden/semilla, filtros,
  conflictos de IDs, UTC→La Paz, vecindad cíclica, insuficientes y ausencia
  de identificadores en la respuesta.
- **2 pruebas Chrome pasaron:** API y portal con ambos roles, 401 sin token,
  métricas de la fuente existente y ocupación intacta; grupos conocidos,
  insuficientes y error en Vue con recuperación a la fuente existente.

Los eventos simulados solo viven en memoria de Python. Para probar la
presentación de grupos conocidos, Playwright intercepta únicamente la respuesta
de patrones y la etiqueta **DEMOSTRACIÓN: datos simulados**. No es una prueba
de ingestión de esos 54 registros en DynamoDB. El recorrido API real sí usa
la fuente existente. Se retira la interceptación y se vuelve a consultar la
API antes de terminar; no se crean cuentas, visitas, eventos ni mensajes para
esta demo, ni quedan datos simulados nuevos que retirar de las bases.

## Reproducir desde PowerShell, raíz del repositorio

```powershell
# Construir y actualizar SOLO la API (no reinicia base ni consumidor).
docker build -t biblioteca-analitica:local analitica-reportes
docker compose --env-file .env.control-accesos -f docker-compose.analytics.yml up -d --no-deps analytics-api

# Pruebas de algoritmo, sin red y sin acceso a bases.
docker run --rm --network none biblioteca-analitica:local /opt/analytics/bin/python -m unittest discover -s clustering -p test_patterns.py -v

# Métricas de patrones simulados en memoria, sin modificar la fuente.
docker run --rm --network none biblioteca-analitica:local /opt/analytics/bin/python clustering/fixtures.py

# Publicar Vue y verificar el portal con las cuentas de prueba locales.
docker compose --env-file .env.control-accesos -f docker-compose.single-spa.yml up -d --build --no-deps biblioteca-shell
node keycloak/run-browser-tests.cjs visit-patterns.spec.ts
```

La API ejecuta `clustering/analyze.py` como subproceso Python con JSON por
stdin, no argumentos individuales ni archivos con visitas. Límite: 50.000
eventos y 40 s; si se supera, devuelve error de servicio, no una muestra parcial
silenciosa. El Scan no es una instantánea global: movimientos concurrentes
pueden entrar en la actualización siguiente. Para una escala mayor se requerirá
extracción incremental, snapshot y ejecución de trabajos fuera de la petición.

Pendiente: identificar procedencia de los fixtures históricos, validar el
límite de 24 h y evaluar segmentos con visitas de operación real suficientes.

Referencias: [KMeans](https://scikit-learn.org/1.6/modules/generated/sklearn.cluster.KMeans.html),
[silhouette](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.silhouette_score.html).
