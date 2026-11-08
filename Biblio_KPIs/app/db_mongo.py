# app/db_mongo.py
"""
Integración con MongoDB para logs y datos no estructurados
"""
from pymongo import MongoClient
from datetime import datetime
import os

# URL de conexión desde variable de entorno
MONGO_URL = os.environ["MONGO_URL"]

# Cliente MongoDB
client = MongoClient(MONGO_URL)
db = client['biblioteca_logs']

# ==================== COLECCIONES ====================

# Colección de logs de IA
ia_logs_collection = db['ia_logs']
anomalias_collection = db['anomalias']
interacciones_collection = db['interacciones']

# ==================== FUNCIONES ====================

def guardar_resultado_ia(tipo: str, resultado: dict):
    """
    Guarda resultados de modelos de IA en MongoDB
    
    Args:
        tipo: Tipo de modelo (deteccion_anomalias, prediccion, nlp, etc.)
        resultado: Diccionario con los resultados del modelo
    """
    try:
        documento = {
            'tipo': tipo,
            'resultado': resultado,
            'timestamp': datetime.now()
        }
        result = ia_logs_collection.insert_one(documento)
        print(f"✅ Resultado de IA guardado: {result.inserted_id}")
        return str(result.inserted_id)
    except Exception as e:
        print(f"❌ Error guardando resultado IA: {e}")
        return None

def guardar_anomalia(anomalia: dict):
    """
    Guarda una anomalía detectada
    
    Args:
        anomalia: Diccionario con información de la anomalía
    """
    try:
        documento = {
            **anomalia,
            'timestamp': datetime.now(),
            'revisada': False
        }
        result = anomalias_collection.insert_one(documento)
        print(f"✅ Anomalía guardada: {result.inserted_id}")
        return str(result.inserted_id)
    except Exception as e:
        print(f"❌ Error guardando anomalía: {e}")
        return None

def guardar_interaccion(usuario: str, consulta: str, respuesta: str, canal: str = 'whatsapp'):
    """
    Guarda una interacción del agente inteligente
    
    Args:
        usuario: ID del usuario
        consulta: Consulta realizada
        respuesta: Respuesta generada
        canal: Canal de comunicación (whatsapp, email, api)
    """
    try:
        documento = {
            'usuario': usuario,
            'consulta': consulta,
            'respuesta': respuesta,
            'canal': canal,
            'timestamp': datetime.now()
        }
        result = interacciones_collection.insert_one(documento)
        return str(result.inserted_id)
    except Exception as e:
        print(f"❌ Error guardando interacción: {e}")
        return None

def obtener_anomalias_no_revisadas(limite=50):
    """Obtiene anomalías pendientes de revisión"""
    try:
        anomalias = list(anomalias_collection.find(
            {'revisada': False}
        ).sort('timestamp', -1).limit(limite))
        
        # Convertir ObjectId a string
        for anomalia in anomalias:
            anomalia['_id'] = str(anomalia['_id'])
        
        return anomalias
    except Exception as e:
        print(f"❌ Error obteniendo anomalías: {e}")
        return []

def obtener_interacciones_recientes(limite=100):
    """Obtiene interacciones recientes del agente"""
    try:
        interacciones = list(interacciones_collection.find().sort('timestamp', -1).limit(limite))
        
        # Convertir ObjectId a string
        for interaccion in interacciones:
            interaccion['_id'] = str(interaccion['_id'])
        
        return interacciones
    except Exception as e:
        print(f"❌ Error obteniendo interacciones: {e}")
        return []

def marcar_anomalia_revisada(anomalia_id: str):
    """Marca una anomalía como revisada"""
    try:
        from bson.objectid import ObjectId
        result = anomalias_collection.update_one(
            {'_id': ObjectId(anomalia_id)},
            {'$set': {'revisada': True, 'fecha_revision': datetime.now()}}
        )
        return result.modified_count > 0
    except Exception as e:
        print(f"❌ Error marcando anomalía: {e}")
        return False

def obtener_estadisticas_ia():
    """Obtiene estadísticas de uso de IA"""
    try:
        stats = {
            'total_logs': ia_logs_collection.count_documents({}),
            'total_anomalias': anomalias_collection.count_documents({}),
            'anomalias_pendientes': anomalias_collection.count_documents({'revisada': False}),
            'total_interacciones': interacciones_collection.count_documents({}),
            'interacciones_hoy': interacciones_collection.count_documents({
                'timestamp': {'$gte': datetime.now().replace(hour=0, minute=0, second=0)}
            })
        }
        return stats
    except Exception as e:
        print(f"❌ Error obteniendo estadísticas: {e}")
        return {}

# Verificar conexión al importar
try:
    client.admin.command('ping')
    print("✅ Conexión a MongoDB exitosa")
except Exception as e:
    print(f"❌ Error conectando a MongoDB: {e}")
