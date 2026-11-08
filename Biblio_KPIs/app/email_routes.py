"""
Endpoint para enviar emails de prueba desde el dashboard
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional
import requests
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

router = APIRouter()

class EmailRequest(BaseModel):
    destinatario: str  # Cambiado de EmailStr a str
    asunto: str
    mensaje: str

class EmailTestRequest(BaseModel):
    destinatario: str  # Cambiado de EmailStr a str
    tipo: str = "prueba"  # prueba, anomalia, prestamo

@router.post("/enviar-email-prueba")
async def enviar_email_prueba(request: EmailTestRequest):
    """
    Envía un email de prueba desde el dashboard
    """
    try:
        # Generar contenido según el tipo
        if request.tipo == "anomalia":
            asunto = "⚠️ Alerta: Anomalías Detectadas en el Sistema"
            mensaje = """
                <h2>Anomalías Detectadas</h2>
                <p>El sistema de Machine Learning ha detectado patrones anómalos en los accesos a la biblioteca.</p>
                <h3>Detalles:</h3>
                <ul>
                    <li><strong>Modelo:</strong> Isolation Forest (sklearn)</li>
                    <li><strong>Anomalías detectadas:</strong> 5</li>
                    <li><strong>Confianza:</strong> 92%</li>
                </ul>
                <h3>Tipos de anomalías:</h3>
                <ul>
                    <li>Accesos fuera de horario: 3 casos</li>
                    <li>Permanencia extrema: 2 casos</li>
                </ul>
                <p><strong>Recomendación:</strong> Revisar política de acceso fuera de horario normal.</p>
            """
        elif request.tipo == "prestamo":
            asunto = "📚 Recordatorio: Devolución de Libro Pendiente"
            mensaje = """
                <h2>Recordatorio de Devolución</h2>
                <p>Estimado usuario,</p>
                <p>Le recordamos que tiene pendiente la devolución del siguiente libro:</p>
                <ul>
                    <li><strong>Libro:</strong> "Cien Años de Soledad"</li>
                    <li><strong>Fecha de préstamo:</strong> 01/12/2025</li>
                    <li><strong>Fecha de devolución:</strong> 15/12/2025</li>
                    <li><strong>Días restantes:</strong> 2 días</li>
                </ul>
                <p>Por favor, acérquese a la biblioteca para realizar la devolución.</p>
                <p>Gracias por usar nuestro sistema.</p>
            """
        else:  # prueba
            asunto = "✅ Email de Prueba - Sistema de Biblioteca"
            mensaje = """
                <h2>Email de Prueba</h2>
                <p>Este es un email de prueba del Sistema Inteligente de Biblioteca.</p>
                <p><strong>Características del sistema:</strong></p>
                <ul>
                    <li>✅ Detección de anomalías con Machine Learning</li>
                    <li>✅ Agente inteligente con LangChain</li>
                    <li>✅ Notificaciones automáticas por email</li>
                    <li>✅ Dashboard en tiempo real</li>
                </ul>
                <p>Si recibiste este email, significa que el sistema de notificaciones está funcionando correctamente.</p>
            """
        
        # Enviar al servicio de notificaciones
        email_data = {
            "destinatario": request.destinatario,
            "asunto": asunto,
            "mensaje": mensaje
        }
        
        response = requests.post(
            'http://notificaciones-service:8001/api/email/enviar',
            json=email_data,
            timeout=10
        )
        
        if response.status_code == 200:
            logger.info(f"📧 Email de prueba enviado a {request.destinatario}")
            return {
                "success": True,
                "mensaje": f"Email enviado exitosamente a {request.destinatario}",
                "tipo": request.tipo,
                "timestamp": datetime.now().isoformat()
            }
        else:
            raise HTTPException(status_code=500, detail="Error al enviar email")
            
    except requests.exceptions.RequestException as e:
        logger.error(f"Error conectando con servicio de notificaciones: {str(e)}")
        raise HTTPException(
            status_code=503,
            detail="Servicio de notificaciones no disponible. Verifica que esté corriendo."
        )
    except Exception as e:
        logger.error(f"Error enviando email: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/test-email-service")
async def test_email_service():
    """
    Verifica si el servicio de email está disponible
    """
    try:
        response = requests.get('http://notificaciones-service:8001/health', timeout=5)
        if response.status_code == 200:
            return {
                "disponible": True,
                "servicio": response.json(),
                "mensaje": "Servicio de email disponible"
            }
    except Exception as e:
        return {
            "disponible": False,
            "error": str(e),
            "mensaje": "Servicio de email no disponible"
        }
