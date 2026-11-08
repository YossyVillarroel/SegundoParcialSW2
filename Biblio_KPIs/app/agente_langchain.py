"""
Módulo de Agente Inteligente con LangChain
Implementa procesamiento mejorado de consultas usando LangChain
"""

from typing import Dict, List, Optional
from datetime import datetime
import logging

# LangChain imports
from langchain.prompts import PromptTemplate, FewShotPromptTemplate
from langchain_community.llms.fake import FakeListLLM

logger = logging.getLogger(__name__)


class AgenteLangChain:
    """
    Agente inteligente mejorado con LangChain para procesamiento de consultas
    Usa FakeListLLM para demo sin necesidad de API keys
    """
    
    def __init__(self):
        """Inicializa el agente con LangChain"""
        self.inicializado = False
        self._inicializar_agente()
        
    def _inicializar_agente(self):
        """Configura LangChain con prompts y cadenas"""
        try:
            # Respuestas predefinidas para FakeListLLM (modo demo)
            respuestas_demo = [
                "La biblioteca está abierta de lunes a viernes de 8:00 AM a 8:00 PM, y sábados de 9:00 AM a 2:00 PM.",
                "Para solicitar un préstamo, debes estar registrado como miembro activo y presentar tu carnet en el mostrador de préstamos.",
                "Puedes renovar tus préstamos hasta 2 veces, siempre que no haya reservas pendientes sobre el material.",
                "El horario de atención es de lunes a viernes de 8:00 AM a 8:00 PM.",
                "Contamos con más de 50,000 libros en diversas categorías: literatura, ciencia, tecnología, historia y más.",
                "Puedes reservar libros a través de nuestro sistema en línea o directamente en la biblioteca.",
                "El tiempo máximo de préstamo es de 15 días para libros regulares y 7 días para material de referencia.",
                "¡Hola! Soy el asistente virtual de la biblioteca. ¿En qué puedo ayudarte hoy?",
                "Para más información, puedes contactarnos al teléfono (555) 123-4567 o visitar nuestro sitio web.",
                "Sí, ofrecemos servicios de escaneo y fotocopiado con un costo mínimo por página."
            ]
            
            # Crear LLM fake para demo (no requiere API)
            self.llm = FakeListLLM(responses=respuestas_demo)
            
            # Template para generación de respuestas
            self.template_respuesta = PromptTemplate(
                input_variables=["consulta", "contexto"],
                template="""Eres un asistente virtual de biblioteca. Responde de manera amable y útil.

Contexto: {contexto}
Consulta del usuario: {consulta}

Respuesta:"""
            )
            
            # Crear cadena usando RunnableSequence (nueva forma, no deprecada)
            # En lugar de LLMChain, usamos: prompt | llm
            self.chain_respuesta = self.template_respuesta | self.llm
            
            # Ejemplos para few-shot learning
            self.ejemplos_consultas = [
                {
                    "consulta": "¿A qué hora abren?",
                    "intencion": "horario",
                    "respuesta": "La biblioteca abre a las 8:00 AM de lunes a viernes."
                },
                {
                    "consulta": "¿Cómo puedo sacar un libro?",
                    "intencion": "prestamo",
                    "respuesta": "Para solicitar un préstamo, presenta tu carnet de miembro en el mostrador."
                },
                {
                    "consulta": "¿Qué libros tienen?",
                    "intencion": "catalogo",
                    "respuesta": "Contamos con más de 50,000 libros en diversas categorías."
                }
            ]
            
            self.inicializado = True
            logger.info("Agente LangChain inicializado correctamente")
            
        except Exception as e:
            logger.error(f"Error al inicializar agente LangChain: {str(e)}")
            self.inicializado = False
    
    def clasificar_intencion(self, consulta: str) -> str:
        """
        Clasifica la intención de la consulta del usuario
        
        Args:
            consulta: Texto de la consulta
            
        Returns:
            Categoría de la intención
        """
        consulta_lower = consulta.lower()
        
        # Clasificación basada en palabras clave (fallback simple)
        if any(palabra in consulta_lower for palabra in ["horario", "hora", "abierto", "cerrado"]):
            return "horario"
        elif any(palabra in consulta_lower for palabra in ["prestamo", "prestar", "sacar", "libro"]):
            return "prestamo"
        elif any(palabra in consulta_lower for palabra in ["catalogo", "libros", "tienen", "buscar"]):
            return "catalogo"
        elif any(palabra in consulta_lower for palabra in ["servicio", "ofrece", "fotocopia", "escaneo"]):
            return "servicios"
        else:
            return "general"
    
    def obtener_contexto(self, intencion: str) -> str:
        """
        Obtiene contexto relevante según la intención
        
        Args:
            intencion: Categoría de la intención
            
        Returns:
            Texto de contexto
        """
        contextos = {
            "horario": "Horario: Lunes a Viernes 8:00-20:00, Sábados 9:00-14:00",
            "prestamo": "Préstamos: Máximo 15 días, renovable 2 veces con carnet de miembro",
            "catalogo": "Catálogo: +50,000 libros en literatura, ciencia, tecnología, historia",
            "servicios": "Servicios: Préstamos, consulta en sala, fotocopias, escaneo, WiFi gratuito",
            "general": "Biblioteca Central - Sistema de gestión inteligente"
        }
        return contextos.get(intencion, contextos["general"])
    
    def procesar_consulta(self, mensaje: str) -> Dict:
        """
        Procesa una consulta del usuario usando LangChain
        
        Args:
            mensaje: Consulta del usuario
            
        Returns:
            Diccionario con respuesta y metadatos
        """
        try:
            if not self.inicializado:
                return self._respuesta_fallback(mensaje)
            
            # Clasificar intención
            intencion = self.clasificar_intencion(mensaje)
            
            # Obtener contexto
            contexto = self.obtener_contexto(intencion)
            
            # Generar respuesta con LangChain
            try:
                # Usar invoke() en lugar de run() con RunnableSequence
                respuesta = self.chain_respuesta.invoke({
                    "consulta": mensaje,
                    "contexto": contexto
                })
            except Exception as e:
                logger.warning(f"Error en cadena LangChain: {str(e)}")
                respuesta = self._generar_respuesta_simple(mensaje, intencion)
            
            return {
                "mensaje_original": mensaje,
                "intencion_detectada": intencion,
                "respuesta": respuesta,
                "agente": "LangChain",
                "framework": "langchain + FakeListLLM",
                "confianza": 0.88,
                "timestamp": datetime.now().isoformat(),
                "contexto_usado": contexto
            }
            
        except Exception as e:
            logger.error(f"Error al procesar consulta: {str(e)}")
            return self._respuesta_fallback(mensaje)
    
    def _generar_respuesta_simple(self, mensaje: str, intencion: str) -> str:
        """Genera respuesta simple basada en intención"""
        respuestas = {
            "horario": "La biblioteca está abierta de lunes a viernes de 8:00 AM a 8:00 PM, y sábados de 9:00 AM a 2:00 PM.",
            "prestamo": "Para solicitar un préstamo, debes estar registrado como miembro activo y presentar tu carnet en el mostrador de préstamos.",
            "catalogo": "Contamos con más de 50,000 libros en diversas categorías: literatura, ciencia, tecnología, historia y más.",
            "servicios": "Ofrecemos servicios de préstamo, consulta en sala, fotocopias, escaneo y WiFi gratuito.",
            "general": "¡Hola! Soy el asistente virtual de la biblioteca. ¿En qué puedo ayudarte hoy?"
        }
        return respuestas.get(intencion, respuestas["general"])
    
    def _respuesta_fallback(self, mensaje: str) -> Dict:
        """Respuesta de fallback si LangChain falla"""
        return {
            "mensaje_original": mensaje,
            "intencion_detectada": "general",
            "respuesta": "Gracias por tu consulta. Un bibliotecario te atenderá pronto.",
            "agente": "Fallback Simple",
            "confianza": 0.5,
            "timestamp": datetime.now().isoformat()
        }
    
    def obtener_ejemplos_consultas(self) -> List[Dict]:
        """Retorna ejemplos de consultas para testing"""
        return self.ejemplos_consultas
    
    def obtener_info_agente(self) -> Dict:
        """Retorna información sobre el agente"""
        return {
            "agente": "LangChain Intelligent Agent",
            "framework": "langchain",
            "llm": "FakeListLLM (Demo Mode)",
            "inicializado": self.inicializado,
            "capacidades": [
                "Clasificación de intenciones",
                "Generación de respuestas contextuales",
                "Procesamiento de lenguaje natural",
                "Few-shot learning"
            ],
            "intenciones_soportadas": [
                "horario",
                "prestamo",
                "catalogo",
                "servicios",
                "general"
            ]
        }


# Instancia global del agente
agente_langchain = AgenteLangChain()
