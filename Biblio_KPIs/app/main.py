from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, FileResponse
from typing import Optional
from datetime import datetime
import os
import sys
import logging

# Configurar logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

sys.path.append('..')
from config import ALLOWED_ORIGINS, DATA_DIR, CSV_DIR
from app.dashboards import (
    # KPIs originales
    get_kpi_estado_documentos, get_kpi_vida_util, get_kpi_preferencia,
    # Nuevos KPIs del sistema inteligente
    get_kpi_ingresos_diarios, get_kpi_reconocimiento_facial, 
    get_kpi_tiempo_permanencia, get_kpi_alertas_automaticas,
    get_dashboard_completo
)
from strawberry.fastapi import GraphQLRouter
from app.schema import schema
from datetime import datetime

# Importar rutas de email
from app.email_routes import router as email_router

app = FastAPI(
    title="Sistema Inteligente de Biblioteca - Dashboard BI",
    description="Microservicio integrado para análisis de biblioteca tradicional y sistema de control de acceso inteligente",
    version="2.0.0"
)

# Configuración de archivos estáticos
app.mount("/static", StaticFiles(directory="static"), name="static")

# Configuración CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/", response_class=HTMLResponse)
def root():
    """Página principal del dashboard visual"""
    return FileResponse('static/index.html')

@app.get("/config")
def get_config():
    """Configuración del cliente"""
    from config import PORT, PUBLIC_HOST
    
    # Para el navegador, usar localhost en lugar de 0.0.0.0
    if PUBLIC_HOST == "0.0.0.0":
        host = "localhost"
    else:
        host = PUBLIC_HOST
    
    return {
        "baseUrl": f"http://{host}:{PORT}",
        "host": host,
        "port": PORT
    }

@app.get("/api")
def api_info():
    """Información de la API"""
    return {
        "message": "Sistema Inteligente de Biblioteca - BI Dashboard",
        "version": "2.0.0",
        "features": [
            "Análisis tradicional de biblioteca",
            "Control de acceso inteligente",
            "Reconocimiento facial",
            "Detección de anomalías",
            "Alertas automáticas",
            "Agente inteligente"
        ],
        "endpoints": {
            "biblioteca_tradicional": [
                "/kpi/estado-documentos",
                "/kpi/vida-util", 
                "/kpi/preferencia"
            ],
            "sistema_inteligente": [
                "/kpi/ingresos-diarios",
                "/kpi/reconocimiento-facial",
                "/kpi/tiempo-permanencia",
                "/kpi/alertas-automaticas"
            ],
            "dashboard_integrado": "/dashboard/completo",
            "dashboard_visual": "/"
        }
    }

# ==================== ENDPOINTS BIBLIOTECA TRADICIONAL ====================
@app.get("/kpi/estado-documentos")
def estado_documentos():
    """Estado actual de los documentos en la biblioteca"""
    return get_kpi_estado_documentos()

@app.get("/kpi/vida-util")
def vida_util():
    """Análisis de vida útil de los documentos"""
    return get_kpi_vida_util()

@app.get("/kpi/preferencia")
def preferencia():
    """Preferencias de préstamo por categoría y tipo de usuario"""
    return get_kpi_preferencia()

# ==================== ENDPOINTS SISTEMA INTELIGENTE ====================
@app.get("/kpi/ingresos-diarios")
def ingresos_diarios(
    desde: Optional[str] = Query(None, description="Fecha inicio (YYYY-MM-DD)"),
    hasta: Optional[str] = Query(None, description="Fecha fin (YYYY-MM-DD)")
):
    """Total de ingresos por día al sistema de biblioteca"""
    return get_kpi_ingresos_diarios(desde, hasta)

@app.get("/kpi/reconocimiento-facial")
def reconocimiento_facial():
    """Estadísticas de reconocimiento facial y precisión del sistema"""
    return get_kpi_reconocimiento_facial()

@app.get("/kpi/tiempo-permanencia")
def tiempo_permanencia():
    """Análisis del tiempo de permanencia de usuarios en la biblioteca"""
    return get_kpi_tiempo_permanencia()

@app.get("/kpi/alertas-automaticas")
def alertas_automaticas():
    """Alertas generadas automáticamente por el agente IA y sistemas ML"""
    return get_kpi_alertas_automaticas()

# ==================== DASHBOARD INTEGRADO ====================
@app.get("/dashboard/completo")
def dashboard_completo():
    """Dashboard integrado con todos los KPIs del sistema tradicional e inteligente"""
    return get_dashboard_completo()

# ==================== ENDPOINTS DE ESTADO DEL SISTEMA ====================
@app.get("/health")
def health_check():
    """Verificación de estado del sistema"""
    try:
        # Intentar cargar datos para verificar conectividad
        from app.data_loader import load_data, load_access_data
        load_data()
        load_access_data()
        return {
            "status": "healthy",
            "timestamp": "2024-11-11T10:30:00Z",
            "services": {
                "database": "connected",
                "ml_models": "operational",
                "facial_recognition": "active",
                "intelligent_agent": "running"
            }
        }
    except Exception as e:
        return {
            "status": "degraded",
            "timestamp": "2024-11-11T10:30:00Z",
            "error": str(e),
            "services": {
                "database": "error",
                "ml_models": "unknown",
                "facial_recognition": "unknown", 
                "intelligent_agent": "unknown"
            }
        }

@app.get("/stats")
def system_stats():
    """Estadísticas rápidas del sistema"""
    try:
        dashboard = get_dashboard_completo()
        if "error" in dashboard:
            return {"error": "No se pudieron cargar las estadísticas"}
        
        resumen = dashboard.get("resumen_ejecutivo", {})
        return {
            "biblioteca": {
                "total_documentos": resumen.get("total_documentos", 0),
                "vida_util_promedio": f"{resumen.get('promedio_vida_util_dias', 0)} días"
            },
            "acceso_inteligente": {
                "ingresos_hoy": resumen.get("ingresos_hoy", 0),
                "eficiencia_facial": f"{resumen.get('eficiencia_reconocimiento', 0)}%",
                "tiempo_promedio_visita": f"{resumen.get('tiempo_promedio_visita_horas', 0)} horas",
                "alertas_pendientes": resumen.get("alertas_pendientes", 0)
            }
        }
    except Exception as e:
        return {"error": f"Error al obtener estadísticas: {str(e)}"}

# ==================== ENDPOINTS AGENTE INTELIGENTE ====================
from app.agente_inteligente import agente_inteligente

@app.get("/ia/anomalias")
def detectar_anomalias():
    """Detección de anomalías usando ML no supervisado (método original)"""
    return agente_inteligente.detectar_anomalias_acceso()

@app.post("/ia/consulta")
def procesar_consulta(mensaje: dict):
    """Procesamiento de lenguaje natural para consultas de usuarios (método original)"""
    if "mensaje" not in mensaje:
        return {"error": "Campo 'mensaje' requerido"}
    return agente_inteligente.procesar_consulta_nlp(mensaje["mensaje"])

@app.get("/ia/prediccion-afluencia")
def prediccion_afluencia(dias: int = Query(7, description="Días a predecir (1-30)")):
    """Predicción de afluencia usando análisis temporal"""
    if dias < 1 or dias > 30:
        return {"error": "Los días deben estar entre 1 y 30"}
    return agente_inteligente.predecir_afluencia(dias)

@app.get("/ia/patrones-usuarios")
def patrones_usuarios():
    """Análisis de patrones de comportamiento de usuarios"""
    return agente_inteligente.analizar_patrones_usuarios()

@app.get("/ia/estado")
def estado_agente():
    """Estado del agente inteligente y sus modelos"""
    return {
        "agente_activo": True,
        "timestamp": "2024-11-11T10:30:00Z",
        "modelos": agente_inteligente.modelos_activos,
        "version": "1.0.0",
        "capacidades": [
            "Detección de anomalías (ML no supervisado)",
            "Procesamiento de lenguaje natural",
            "Predicción de afluencia",
            "Análisis de patrones de usuarios",
            "Generación automática de alertas",
            "Respuestas automatizadas"
        ]
    }

# ==================== NUEVOS ENDPOINTS ML Y LANGCHAIN ====================
from app.ml_models import modelo_anomalias
from app.agente_langchain import agente_langchain
from app.data_loader import load_access_data

@app.get("/ia/anomalias-ml")
def detectar_anomalias_ml():
    """Detección de anomalías usando Isolation Forest (sklearn) - MODELO ML REAL"""
    try:
        # Cargar datos de accesos (load_access_data retorna tupla)
        accesos, _, _ = load_access_data()
        
        # Entrenar modelo si no está entrenado
        if not modelo_anomalias.entrenado:
            resultado_entrenamiento = modelo_anomalias.entrenar_modelo(accesos)
            if "error" in resultado_entrenamiento:
                return resultado_entrenamiento
        
        # Detectar anomalías
        resultado = modelo_anomalias.detectar_anomalias(accesos)
        
        # Guardar en MongoDB si está disponible
        try:
            from app.db_mongo import guardar_resultado_ia
            guardar_resultado_ia('deteccion_anomalias_ml', resultado)
        except Exception as e:
            logger.warning(f"No se pudo guardar en MongoDB: {str(e)}")
        
        # NUEVO: Enviar email si hay anomalías críticas
        if resultado.get('anomalias_detectadas', 0) > 0:
            try:
                import requests
                anomalias_criticas = [a for a in resultado.get('anomalias_por_tipo', []) if a.get('severidad') == 'alta']
                
                if len(anomalias_criticas) > 0:
                    email_data = {
                        "destinatario": os.getenv('ADMIN_EMAIL', 'admin@biblioteca.com'),
                        "asunto": f"⚠️ Alerta: {len(anomalias_criticas)} Anomalías Críticas Detectadas",
                        "mensaje": f"""
                            <h2>Anomalías Detectadas por el Sistema ML</h2>
                            <p><strong>Modelo:</strong> {resultado.get('modelo')}</p>
                            <p><strong>Total de anomalías:</strong> {resultado.get('anomalias_detectadas')}</p>
                            <p><strong>Confianza del modelo:</strong> {resultado.get('confianza') * 100}%</p>
                            <h3>Anomalías Críticas:</h3>
                            <ul>
                                {''.join([f"<li><strong>{a['tipo']}:</strong> {a['descripcion']}</li>" for a in anomalias_criticas])}
                            </ul>
                            <h3>Recomendaciones:</h3>
                            <ul>
                                {''.join([f"<li>{r}</li>" for r in resultado.get('recomendaciones', [])])}
                            </ul>
                        """
                    }
                    
                    # Enviar email al servicio de notificaciones
                    requests.post('http://notificaciones-service:8001/api/email/enviar', 
                                json=email_data, timeout=5)
                    logger.info(f"📧 Email de alerta enviado por {len(anomalias_criticas)} anomalías críticas")
            except Exception as e:
                logger.warning(f"No se pudo enviar email de alerta: {str(e)}")
        
        return resultado
        
    except Exception as e:
        return {
            "error": f"Error en detección ML: {str(e)}",
            "timestamp": datetime.now().isoformat()
        }

@app.post("/ia/consulta-langchain")
def procesar_consulta_langchain(mensaje: dict):
    """Procesamiento de consultas con LangChain - AGENTE MEJORADO"""
    if "mensaje" not in mensaje:
        return {"error": "Campo 'mensaje' requerido"}
    
    try:
        resultado = agente_langchain.procesar_consulta(mensaje["mensaje"])
        
        # Guardar interacción en MongoDB si está disponible
        try:
            from app.db_mongo import guardar_interaccion
            guardar_interaccion({
                "mensaje": mensaje["mensaje"],
                "respuesta": resultado["respuesta"],
                "agente": "langchain"
            })
        except Exception as e:
            logger.warning(f"No se pudo guardar interacción: {str(e)}")
        
        return resultado
        
    except Exception as e:
        return {
            "error": f"Error en LangChain: {str(e)}",
            "timestamp": datetime.now().isoformat()
        }

@app.get("/ia/modelo-info")
def info_modelo_ml():
    """Información sobre el modelo ML de detección de anomalías"""
    return modelo_anomalias.obtener_info_modelo()

@app.get("/ia/agente-info")
def info_agente_langchain():
    """Información sobre el agente LangChain"""
    return agente_langchain.obtener_info_agente()

@app.get("/ia/ejemplos-consultas")
def ejemplos_consultas():
    """Ejemplos de consultas para probar el agente"""
    return {
        "ejemplos": agente_langchain.obtener_ejemplos_consultas(),
        "instrucciones": "Usa estos ejemplos con el endpoint POST /ia/consulta-langchain"
    }

@app.on_event("startup")
async def startup_event():
    """Evento de inicio: entrenar modelo ML con datos históricos"""
    try:
        logger.info("Iniciando entrenamiento del modelo ML...")
        # load_access_data() retorna (accesos, reconocimiento, alertas)
        accesos, _, _ = load_access_data()
        resultado = modelo_anomalias.entrenar_modelo(accesos)
        if resultado.get("entrenado"):
            logger.info(f"✅ Modelo ML entrenado: {resultado['estadisticas']['anomalias_detectadas']} anomalías detectadas")
        else:
            logger.warning(f"⚠️ No se pudo entrenar el modelo: {resultado.get('error')}")
    except Exception as e:
        logger.error(f"❌ Error al entrenar modelo en startup: {str(e)}")


# Configuración de GraphQL
graphql_app = GraphQLRouter(schema)
app.include_router(graphql_app, prefix="/graphql")

# Configuración de rutas de email
app.include_router(email_router, prefix="/api/email", tags=["Email"])
