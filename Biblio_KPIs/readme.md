# Sistema de Business Intelligence para Biblioteca - SW2-BI

## Descripción General

Este proyecto implementa un sistema completo de Business Intelligence para gestión y análisis de bibliotecas, que combina análisis de datos tradicionales con funcionalidades avanzadas de inteligencia artificial. El sistema proporciona insights detallados sobre el uso de la biblioteca, control de acceso inteligente, y análisis predictivo de comportamientos de usuarios.

## Tecnologías Utilizadas

- **Backend**: FastAPI 0.115.12 con Uvicorn
- **Análisis de Datos**: Pandas 2.2.3, NumPy 2.2.6
- **Visualización**: Chart.js, Bootstrap 5
- **API GraphQL**: Strawberry GraphQL 0.270.4
- **Inteligencia Artificial**: Simulación de ML con scikit-learn patterns
- **Base de Datos**: CSV files (simulación de datos reales)

## Arquitectura del Sistema

```
SW2-BI/
├── app/
│   ├── main.py              # Servidor FastAPI principal
│   ├── dashboards.py        # Lógica de KPIs y análisis
│   ├── data_loader.py       # Carga y procesamiento de datos
│   ├── schema.py            # Schema GraphQL
│   └── agente_inteligente.py # Módulo de IA y ML
├── data/                    # Archivos CSV con datos simulados
├── static/                  # Dashboard web y assets
├── docker-compose.yml       # Configuración Docker
└── requirements.txt         # Dependencias Python
```

## KPIs Implementados

### 1. **Ingresos Diarios a la Biblioteca**
- **Descripción**: Monitorea el flujo diario de visitantes y patrones de afluencia
- **Fuente de Datos**: `data/accesos_control.csv`
- **Métricas Calculadas**:
  - Total de ingresos por día
  - Promedio de ingresos diarios
  - Distribución por franjas horarias
  - Tendencias semanales y mensuales
- **Visualización**: Gráfico de líneas temporal + gráfico de barras por horas

### 2. **Reconocimiento Facial y Control de Acceso**
- **Descripción**: Análisis de efectividad del sistema biométrico de acceso
- **Fuente de Datos**: `data/reconocimiento_facial.csv`
- **Métricas Calculadas**:
  - Tasa de éxito del reconocimiento facial
  - Distribución por niveles de confianza (Alta: >90%, Media: 70-90%, Baja: <70%)
  - Intentos fallidos y patrones de error
  - Tiempo promedio de procesamiento
- **Visualización**: Gráfico de dona para distribución + métricas de rendimiento

### 3. **Tiempo de Permanencia de Usuarios**
- **Descripción**: Analiza cuánto tiempo permanecen los usuarios en las instalaciones
- **Fuente de Datos**: `data/accesos_control.csv` (procesando entrada/salida)
- **Métricas Calculadas**:
  - Tiempo promedio de permanencia
  - Distribución por rangos temporales
  - Correlación con tipos de usuario
  - Patrones por días de la semana
- **Visualización**: Histograma de distribución + estadísticas descriptivas

### 4. **Alertas Automáticas del Sistema**
- **Descripción**: Monitoreo de incidentes y sistema de alertas automatizado
- **Fuente de Datos**: `data/alertas_sistema.csv`
- **Métricas Calculadas**:
  - Total de alertas por tipo y criticidad
  - Tiempo promedio de resolución
  - Alertas pendientes vs resueltas
  - Eficiencia del sistema de respuesta
- **Visualización**: Dashboard de alertas con estados y tiempos

### 5. **Estado de Documentos** (KPI Adicional)
- **Descripción**: Monitoreo del estado y disponibilidad de la colección
- **Fuente de Datos**: `data/documentos.csv`, `data/estados_documento.csv`
- **Métricas Calculadas**:
  - Distribución por estados (Disponible, Prestado, Mantenimiento, Perdido)
  - Documentos más solicitados
  - Rotación de la colección

### 6. **Vida Útil de Documentos** (KPI Adicional)
- **Descripción**: Análisis del ciclo de vida y deterioro de documentos
- **Fuente de Datos**: `data/documentos.csv`
- **Métricas Calculadas**:
  - Documentos próximos a mantenimiento
  - Vida útil promedio por categoría
  - Proyecciones de reemplazo

### 7. **Preferencias de Usuarios** (KPI Adicional)
- **Descripción**: Análisis de patrones de comportamiento y preferencias
- **Fuente de Datos**: `data/usuarios.csv`, `data/prestamos.csv`
- **Métricas Calculadas**:
  - Categorías más populares
  - Patrones de préstamo por tipo de usuario
  - Recomendaciones automáticas

## Funcionalidades de Inteligencia Artificial

### 1. **Detección de Anomalías**
- **Función**: `detectar_anomalias_acceso()`
- **Descripción**: Identifica patrones inusuales en accesos y comportamientos
- **Algoritmo**: Simulación de Isolation Forest
- **Output**: Alertas automáticas para supervisión

### 2. **Procesamiento de Lenguaje Natural (NLP)**
- **Función**: `procesar_consulta_nlp()`
- **Descripción**: Interpreta consultas en lenguaje natural sobre la biblioteca
- **Capacidades**: Análisis de sentimientos, extracción de entidades, respuestas automáticas
- **Output**: Respuestas contextuales a preguntas de usuarios

### 3. **Predicción de Afluencia**
- **Función**: `predecir_afluencia()`
- **Descripción**: Predice patrones de visitas futuras
- **Variables**: Día de la semana, época del año, eventos especiales
- **Output**: Proyecciones para planificación de recursos

### 4. **Análisis de Patrones de Usuarios**
- **Función**: `analizar_patrones_usuarios()`
- **Descripción**: Segmentación automática de usuarios basada en comportamiento
- **Técnica**: Clustering simulado
- **Output**: Perfiles de usuario para personalización

## Estructura de Datos

### Archivos CSV Principales:

1. **accesos_control.csv**
   - `usuario_id`: Identificador único del usuario
   - `timestamp_entrada`: Fecha y hora de ingreso
   - `timestamp_salida`: Fecha y hora de salida
   - `metodo_acceso`: Tipo de acceso (facial, tarjeta, manual)

2. **reconocimiento_facial.csv**
   - `timestamp`: Momento del intento de acceso
   - `usuario_id`: ID del usuario (si se reconoció)
   - `confianza`: Nivel de confianza del reconocimiento (0-100)
   - `exitoso`: Boolean de éxito del reconocimiento

3. **alertas_sistema.csv**
   - `timestamp`: Momento de la alerta
   - `tipo_alerta`: Categoría de la alerta
   - `criticidad`: Nivel de urgencia (Baja, Media, Alta, Crítica)
   - `descripcion`: Detalle del incidente
   - `estado`: Estado actual (Pendiente, En Proceso, Resuelta)
   - `tiempo_resolucion`: Tiempo en resolver (si aplica)

4. **usuarios.csv**
   - `id`: Identificador único
   - `nombre`: Nombre completo
   - `tipo`: Tipo de usuario (Estudiante, Docente, Investigador, Visitante)
   - `fecha_registro`: Fecha de alta en el sistema

5. **documentos.csv**
   - `id`: Identificador único del documento
   - `titulo`: Título del documento
   - `autor`: Autor principal
   - `categoria`: Categoría temática
   - `fecha_adquisicion`: Fecha de ingreso a la biblioteca
   - `estado_fisico`: Condición del documento

6. **prestamos.csv**
   - `id`: ID del préstamo
   - `usuario_id`: Usuario que realizó el préstamo
   - `documento_id`: Documento prestado
   - `fecha_prestamo`: Fecha de inicio
   - `fecha_devolucion`: Fecha de retorno (si aplica)

7. **estados_documento.csv**
   - `documento_id`: Referencia al documento
   - `estado`: Estado actual (Disponible, Prestado, Mantenimiento, Perdido)
   - `fecha_cambio`: Última modificación de estado

## Instalación y Configuración

### Prerrequisitos
- Python 3.8+
- pip (gestor de paquetes Python)

### Instalación

1. **Clonar el repositorio**:
```bash
git clone [URL_DEL_REPOSITORIO]
cd SW2-BI
```

2. **Crear entorno virtual**:
```bash
python -m venv venv
venv\Scripts\activate  # Windows
# source venv/bin/activate  # Linux/Mac
```

3. **Instalar dependencias**:
```bash
pip install -r requirements.txt
```

4. **Configurar el servidor**:

**Opción A - Configuración automática:**
```bash
python setup_config.py
```

**Opción B - Configuración manual:**
```bash
cp config.example.py config.py
# Editar config.py según tus necesidades
```

### Dependencias Principales
```
fastapi==0.115.12
uvicorn==0.32.1
pandas==2.2.3
numpy==2.2.6
strawberry-graphql==0.270.4
python-multipart==0.0.19
```

## Configuración de Red

El sistema utiliza configuración centralizada para host y puerto:

### Configuraciones Predefinidas:

**Desarrollo Local:**
```python
HOST = "127.0.0.1"  # Solo acceso local
PORT = 8000
```

**Desarrollo en Red:**
```python
HOST = "0.0.0.0"    # Acceso desde la red
PORT = 8000
```

**Producción:**
```python
HOST = "0.0.0.0"    # Acceso público
PORT = 80           # Puerto estándar HTTP
```

### Script de Configuración Rápida:
```bash
python setup_config.py
```

## Ejecución del Sistema

### Opción 1: Ejecución Directa (Recomendada)
```bash
python run.py
```

### Opción 2: Con Uvicorn Manual
```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Opción 3: Docker (Opcional)
```bash
docker-compose up -d
```

## Acceso al Dashboard

Una vez iniciado el servidor, acceder a:
- **Dashboard Principal**: http://127.0.0.1:8000/
- **API Docs**: http://127.0.0.1:8000/docs
- **GraphQL Playground**: http://127.0.0.1:8000/graphql

## API Endpoints

### KPIs Principales
- `GET /kpi/ingresos-diarios` - Datos de ingresos diarios
- `GET /kpi/reconocimiento-facial` - Métricas de reconocimiento facial
- `GET /kpi/tiempo-permanencia` - Análisis de permanencia
- `GET /kpi/alertas-automaticas` - Sistema de alertas

### KPIs Adicionales
- `GET /kpi/estado-documentos` - Estado de la colección
- `GET /kpi/vida-util` - Análisis de vida útil
- `GET /kpi/preferencia` - Patrones de preferencias

### Inteligencia Artificial
- `GET /ia/anomalias` - Detección de anomalías
- `POST /ia/consulta-nlp` - Procesamiento NLP
- `GET /ia/prediccion-afluencia` - Predicciones de afluencia
- `GET /ia/patrones-usuarios` - Análisis de patrones

### Dashboard Completo
- `GET /dashboard/completo` - Datos consolidados para dashboard

## Características del Dashboard

### Interfaz de Usuario
- **Diseño Responsivo**: Compatible con desktop, tablet y móvil
- **Navegación por Pestañas**: 4 secciones principales de KPIs
- **Visualizaciones Interactivas**: Charts.js con zoom y filtros
- **Tema Moderno**: Glassmorphism design con gradientes

### Funcionalidades Visuales
- **Gráficos Dinámicos**: Actualización automática de datos
- **Filtros Temporales**: Selección de períodos específicos
- **Métricas en Tiempo Real**: Indicadores clave destacados
- **Chat IA**: Interfaz para consultas en lenguaje natural

### Características Técnicas
- **Carga Asíncrona**: Datos se cargan independientemente
- **Caché de Datos**: Optimización de rendimiento
- **Manejo de Errores**: Recuperación graceful ante fallos
- **Accesibilidad**: Cumple estándares WCAG

## Desarrollo y Extensión

### Agregar Nuevos KPIs
1. Definir función en `app/dashboards.py`
2. Crear endpoint en `app/main.py`
3. Actualizar frontend en `static/dashboard.js`
4. Agregar visualización en `static/index.html`

### Integrar Nuevas Fuentes de Datos
1. Agregar archivo CSV en `data/`
2. Actualizar `app/data_loader.py`
3. Modificar funciones de análisis correspondientes

### Personalizar IA
1. Extender `app/agente_inteligente.py`
2. Implementar algoritmos reales de ML
3. Conectar con APIs externas de IA

## Simulación vs Producción

### Estado Actual (Simulación)
- Datos CSV estáticos para demostración
- Algoritmos de IA simulados
- Métricas calculadas sobre datos de prueba

### Migración a Producción
- Conectar a base de datos real (PostgreSQL/MySQL)
- Implementar modelos ML entrenados
- Integrar sistemas biométricos reales
- Configurar alertas por email/SMS

## Monitoreo y Mantenimiento

### Logs del Sistema
- Logs automáticos en consola
- Tracking de errores y excepciones
- Métricas de rendimiento de endpoints

### Optimización de Rendimiento
- Caché de consultas frecuentes
- Paginación para datasets grandes
- Compresión de respuestas API

## Contribución

Para contribuir al proyecto:
1. Fork del repositorio
2. Crear branch para nueva funcionalidad
3. Implementar cambios con tests
4. Crear Pull Request con descripción detallada

## Licencia

Proyecto académico desarrollado para SW2 - Universidad [Nombre]. 
Uso exclusivamente educativo y de investigación.

---

**Versión**: 2.0.0  
**Última Actualización**: Enero 2025  
**Mantenedor**: Equipo SW2-BI  
**Soporte**: [Información de contacto]