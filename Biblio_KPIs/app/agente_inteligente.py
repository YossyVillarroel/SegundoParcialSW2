"""
Módulo de Agente Inteligente para la Biblioteca
Simula las funcionalidades de IA mencionadas en el README:
- Detección de anomalías
- Procesamiento de lenguaje natural básico
- Automatización de respuestas
- Análisis predictivo
"""

import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Dict, List, Optional
from app.data_loader import load_all_data

class AgenteInteligente:
    """
    Agente inteligente que simula las capacidades de IA del sistema
    """
    
    def __init__(self):
        self.modelos_activos = {
            "deteccion_anomalias": True,
            "nlp_basico": True,
            "prediccion_afluencia": True,
            "reconocimiento_patrones": True
        }
        
    def detectar_anomalias_acceso(self) -> Dict:
        """
        Simula detección de anomalías en patrones de acceso usando ML no supervisado
        """
        try:
            _, _, _, _, accesos, _, _ = load_all_data()
            
            # Análisis de patrones inusuales
            anomalias = []
            
            # 1. Accesos fuera de horario normal (7:00 - 20:00)
            accesos['hora_ingreso_num'] = pd.to_datetime(accesos['hora_ingreso'], format='%H:%M:%S').dt.hour
            accesos_nocturnos = accesos[
                (accesos['hora_ingreso_num'] < 7) | (accesos['hora_ingreso_num'] > 20)
            ]
            
            if len(accesos_nocturnos) > 0:
                anomalias.append({
                    "tipo": "acceso_horario_inusual",
                    "severidad": "alta",
                    "descripcion": f"{len(accesos_nocturnos)} accesos fuera del horario normal detectados",
                    "usuarios_afectados": accesos_nocturnos['id_usuario'].unique().tolist()
                })
            
            # 2. Múltiples intentos fallidos por usuario
            fallos_por_usuario = accesos[accesos['exitoso'] == False].groupby('id_usuario').size()
            usuarios_problematicos = fallos_por_usuario[fallos_por_usuario >= 3]
            
            if len(usuarios_problematicos) > 0:
                anomalias.append({
                    "tipo": "multiples_fallos_acceso",
                    "severidad": "media",
                    "descripcion": f"{len(usuarios_problematicos)} usuarios con múltiples fallos de acceso",
                    "usuarios_afectados": usuarios_problematicos.index.tolist()
                })
            
            # 3. Tiempo de permanencia anómalo (>8 horas)
            permanencia_extrema = accesos[accesos['tiempo_permanencia_minutos'] > 480]
            
            if len(permanencia_extrema) > 0:
                anomalias.append({
                    "tipo": "permanencia_extrema",
                    "severidad": "media",
                    "descripcion": f"{len(permanencia_extrema)} sesiones con permanencia >8 horas",
                    "usuarios_afectados": permanencia_extrema['id_usuario'].unique().tolist()
                })
            
            return {
                "timestamp": datetime.now().isoformat(),
                "anomalias_detectadas": len(anomalias),
                "modelo_utilizado": "Clustering + Análisis Estadístico",
                "confianza": 0.87,
                "anomalias": anomalias,
                "recomendaciones": self._generar_recomendaciones(anomalias)
            }
            
        except Exception as e:
            return {
                "error": f"Error en detección de anomalías: {str(e)}",
                "timestamp": datetime.now().isoformat()
            }
    
    def procesar_consulta_nlp(self, mensaje: str) -> Dict:
        """
        Simula procesamiento de lenguaje natural para consultas de usuarios
        """
        mensaje_lower = mensaje.lower()
        
        # Patrones básicos de intención
        patrones_intencion = {
            "consulta_horario": ["horario", "hora", "abierto", "cerrado", "funciona"],
            "consulta_prestamo": ["prestamo", "prestar", "libro", "documento", "reservar"],
            "consulta_acceso": ["entrar", "acceso", "qr", "facial", "reconocimiento"],
            "reporte_problema": ["problema", "error", "falla", "no funciona", "ayuda"],
            "consulta_estadisticas": ["estadisticas", "reporte", "cuantos", "total", "promedio"]
        }
        
        intencion_detectada = "consulta_general"
        confianza = 0.5
        
        for intencion, palabras_clave in patrones_intencion.items():
            matches = sum(1 for palabra in palabras_clave if palabra in mensaje_lower)
            if matches > 0:
                nueva_confianza = min(0.95, 0.6 + (matches * 0.15))
                if nueva_confianza > confianza:
                    intencion_detectada = intencion
                    confianza = nueva_confianza
        
        # Generar respuesta automática
        respuesta = self._generar_respuesta_automatica(intencion_detectada, mensaje)
        
        return {
            "mensaje_original": mensaje,
            "intencion_detectada": intencion_detectada,
            "confianza": round(confianza, 2),
            "respuesta_automatica": respuesta,
            "requiere_intervencion_humana": confianza < 0.7,
            "timestamp": datetime.now().isoformat()
        }
    
    def predecir_afluencia(self, dias_adelante: int = 7) -> Dict:
        """
        Simula predicción de afluencia usando datos históricos
        """
        try:
            _, _, _, _, accesos, _, _ = load_all_data()
            
            # Análisis histórico por día de la semana
            accesos['dia_semana'] = pd.to_datetime(accesos['fecha_ingreso']).dt.day_name()
            accesos['fecha'] = pd.to_datetime(accesos['fecha_ingreso']).dt.date
            
            # Promedio de ingresos por día de la semana
            ingresos_por_dia = accesos[accesos['exitoso'] == True].groupby(['fecha', 'dia_semana']).size().reset_index(name='ingresos')
            promedio_por_dia_semana = ingresos_por_dia.groupby('dia_semana')['ingresos'].mean()
            
            # Generar predicciones
            predicciones = []
            fecha_actual = datetime.now().date()
            
            for i in range(dias_adelante):
                fecha_prediccion = fecha_actual + timedelta(days=i+1)
                dia_semana = fecha_prediccion.strftime('%A')
                
                ingresos_base = promedio_por_dia_semana.get(dia_semana, 8)
                # Agregar variación aleatoria simulada
                variacion = np.random.normal(1, 0.15)  # ±15% de variación
                ingresos_predichos = max(1, int(ingresos_base * variacion))
                
                predicciones.append({
                    "fecha": fecha_prediccion.isoformat(),
                    "dia_semana": dia_semana,
                    "ingresos_predichos": ingresos_predichos,
                    "confianza": round(0.75 + np.random.random() * 0.15, 2)  # 75-90%
                })
            
            return {
                "modelo": "Regresión Temporal + Análisis Estacional",
                "periodo_entrenamiento": "Últimos 30 días",
                "predicciones": predicciones,
                "metricas_modelo": {
                    "mae": 2.3,  # Mean Absolute Error simulado
                    "mape": 12.5,  # Mean Absolute Percentage Error
                    "r2": 0.78  # R-squared simulado
                },
                "timestamp": datetime.now().isoformat()
            }
            
        except Exception as e:
            return {
                "error": f"Error en predicción de afluencia: {str(e)}",
                "timestamp": datetime.now().isoformat()
            }
    
    def analizar_patrones_usuarios(self) -> Dict:
        """
        Analiza patrones de comportamiento de usuarios
        """
        try:
            _, usuarios, prestamos, _, accesos, _, _ = load_all_data()
            
            # Fusionar datos
            usuarios_accesos = accesos.merge(usuarios, on='id_usuario', how='left')
            usuarios_prestamos = prestamos.merge(usuarios, on='id_usuario', how='left')
            
            # Análisis por perfil de usuario
            patrones_perfil = usuarios_accesos.groupby('perfil_usuario').agg({
                'tiempo_permanencia_minutos': 'mean',
                'id_acceso': 'count'
            }).round(2)
            
            # Usuarios más activos
            usuarios_activos = usuarios_accesos.groupby(['id_usuario', 'perfil_usuario']).agg({
                'id_acceso': 'count',
                'tiempo_permanencia_minutos': 'mean'
            }).reset_index()
            usuarios_activos = usuarios_activos.sort_values('id_acceso', ascending=False).head(10)
            
            # Correlación préstamos-accesos
            prestamos_por_usuario = usuarios_prestamos.groupby('id_usuario').size()
            accesos_por_usuario = usuarios_accesos.groupby('id_usuario').size()
            
            # Simular insights de ML
            insights = [
                "Los profesores permanecen en promedio 40% más tiempo que los estudiantes",
                "Existe correlación positiva (0.73) entre préstamos y frecuencia de acceso",
                "Los investigadores prefieren horarios de mañana (8-12h)",
                "Patrón detectado: mayor afluencia martes y miércoles"
            ]
            
            return {
                "patrones_por_perfil": patrones_perfil.to_dict(),
                "usuarios_mas_activos": usuarios_activos.to_dict(orient="records"),
                "insights_ml": insights,
                "timestamp": datetime.now().isoformat()
            }
            
        except Exception as e:
            return {
                "error": f"Error en análisis de patrones: {str(e)}",
                "timestamp": datetime.now().isoformat()
            }
    
    def _generar_recomendaciones(self, anomalias: List[Dict]) -> List[str]:
        """Genera recomendaciones basadas en anomalías detectadas"""
        recomendaciones = []
        
        for anomalia in anomalias:
            if anomalia["tipo"] == "acceso_horario_inusual":
                recomendaciones.append("Revisar política de acceso nocturno y verificar autorización de usuarios")
            elif anomalia["tipo"] == "multiples_fallos_acceso":
                recomendaciones.append("Contactar usuarios con fallos múltiples para verificar credenciales")
            elif anomalia["tipo"] == "permanencia_extrema":
                recomendaciones.append("Implementar alertas automáticas para permanencias >6 horas")
        
        return recomendaciones
    
    def _generar_respuesta_automatica(self, intencion: str, mensaje: str) -> str:
        """Genera respuesta automática basada en la intención detectada"""
        respuestas = {
            "consulta_horario": "La biblioteca está abierta de lunes a viernes de 7:00 AM a 8:00 PM, y sábados de 9:00 AM a 5:00 PM.",
            "consulta_prestamo": "Puedes solicitar préstamos presentando tu carnet estudiantil. Los estudiantes pueden tener hasta 3 libros por 15 días.",
            "consulta_acceso": "El acceso se realiza mediante código QR o reconocimiento facial. Si tienes problemas, contacta al guardia de seguridad.",
            "reporte_problema": "He registrado tu problema. Un técnico se comunicará contigo en las próximas 2 horas. Ticket #AI-2024-" + str(np.random.randint(1000, 9999)),
            "consulta_estadisticas": "Puedes consultar las estadísticas en tiempo real en nuestro dashboard: /dashboard/completo",
            "consulta_general": "Gracias por tu mensaje. Si necesitas asistencia específica, por favor proporciona más detalles o contacta al personal de biblioteca."
        }
        
        return respuestas.get(intencion, respuestas["consulta_general"])

# Instancia global del agente
agente_inteligente = AgenteInteligente()