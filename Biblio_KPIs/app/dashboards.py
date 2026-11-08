import pandas as pd
from datetime import datetime
from typing import Optional
# Asumiendo que app.data_loader.load_data retorna DataFrames en el orden:
# documentos, usuarios, prestamos, estados
from app.data_loader import load_data
def get_kpi_estado_documentos():
    _, _, _, estados = load_data()
    estados['fecha_estado'] = pd.to_datetime(estados['fecha_estado'])
    latest = estados.sort_values('fecha_estado').groupby('id_documento').tail(1)
    conteo = latest['estado_actual'].value_counts().to_dict()
    return conteo

def get_kpi_vida_util():
    documentos, _, prestamos, _ = load_data()
    prestamos_grouped = prestamos.groupby("id_documento").agg({
        "fecha_prestamo": ["count", "min", "max"]
    })
    prestamos_grouped.columns = ['total_prestamos', 'primer_prestamo', 'ultimo_prestamo']
    merged = documentos.merge(prestamos_grouped, left_on="id_documento", right_index=True, how="left")

    merged['ultimo_prestamo'] = pd.to_datetime(merged['ultimo_prestamo'])
    merged['fecha_adquisicion'] = pd.to_datetime(merged['fecha_adquisicion'])

    merged['vida_util'] = (merged['ultimo_prestamo'] - merged['fecha_adquisicion']).dt.days.fillna(0)

    vida_promedio = merged['vida_util'].mean()
    return {"promedio_dias_vida_util": round(vida_promedio, 2)}

def get_kpi_preferencia():
    documentos, usuarios, prestamos, _ = load_data()
    merged = prestamos.merge(documentos, on="id_documento").merge(usuarios, on="id_usuario")
    popularidad = merged.groupby(['tipo_recurso', 'categoria', 'perfil_usuario']).size().reset_index(name="total_prestamos")
    return popularidad.sort_values("total_prestamos", ascending=False).head(10).to_dict(orient="records")

def filtrar_por_periodo(df, fecha_col, desde=None, hasta=None):
    df[fecha_col] = pd.to_datetime(df[fecha_col])
    if desde:
        df = df[df[fecha_col] >= pd.to_datetime(desde)]
    if hasta:
        df = df[df[fecha_col] <= pd.to_datetime(hasta)]
    return df

# --- KPI 1: Estado de documentos ---
def get_estado_documentos_resumen(desde: Optional[str] = None, hasta: Optional[str] = None):
    documentos, _, _, _ = load_data()
    documentos = filtrar_por_periodo(documentos, "fecha_adquisicion", desde, hasta)
    estado_counts = documentos["estado"].value_counts().to_dict()
    total = documentos.shape[0]
    resumen = [{
        "estado": estado,
        "cantidad": cantidad,
        "porcentaje": round((cantidad / total) * 100, 2)
    } for estado, cantidad in estado_counts.items()]
    return resumen

def get_estado_documentos_por_fecha(agrupar_por: str = "mes"):
    documentos, _, _, _ = load_data()
    documentos["fecha"] = pd.to_datetime(documentos["fecha_adquisicion"])

    if agrupar_por == "mes":
        documentos["periodo"] = documentos["fecha"].dt.to_period("M").astype(str)
    elif agrupar_por == "trimestre":
        documentos["periodo"] = documentos["fecha"].dt.to_period("Q").astype(str)
    elif agrupar_por == "año":
        documentos["periodo"] = documentos["fecha"].dt.to_period("Y").astype(str)
    else:
        raise ValueError("El argumento 'agrupar_por' debe ser 'mes', 'trimestre' o 'año'.")

    grouped = documentos.groupby(["periodo", "estado"]).size().unstack(fill_value=0).reset_index()
    return grouped.to_dict(orient="records")

def get_estado_documentos_detalle():
    documentos, _, _, _ = load_data()
    return documentos[["id_documento", "titulo", "estado", "fecha_adquisicion"]].to_dict(orient="records")


# --- KPI 2: Vida útil ---
def get_vida_util_resumen(desde: Optional[str] = None, hasta: Optional[str] = None):
    documentos, _, prestamos, _ = load_data()
    documentos = filtrar_por_periodo(documentos, "fecha_adquisicion", desde, hasta)
    prestamos_grouped = prestamos.groupby("id_documento").agg({
        "fecha_prestamo": ["count", "min", "max"]
    })
    prestamos_grouped.columns = ["total_prestamos", "primer_prestamo", "ultimo_prestamo"]
    merged = documentos.merge(prestamos_grouped, left_on="id_documento", right_index=True, how="left")

    merged["ultimo_prestamo"] = pd.to_datetime(merged["ultimo_prestamo"])
    merged["fecha_adquisicion"] = pd.to_datetime(merged["fecha_adquisicion"])

    merged["vida_util"] = (merged["ultimo_prestamo"] - merged["fecha_adquisicion"]).dt.days.fillna(0)
    merged["total_prestamos"] = merged["total_prestamos"].fillna(0)

    vida_promedio = merged["vida_util"].mean()
    promedio_prestamos = merged["total_prestamos"].mean()

    return {
        "promedio_dias_vida_util": round(vida_promedio, 2),
        "promedio_prestamos": round(promedio_prestamos, 2)
    }

def get_vida_util_por_categoria(campo: str = "tipo_recurso"):
    documentos, _, prestamos, _ = load_data()
    prestamos_grouped = prestamos.groupby("id_documento").agg({
        "fecha_prestamo": ["count", "min", "max"]
    })
    prestamos_grouped.columns = ["total_prestamos", "primer_prestamo", "ultimo_prestamo"]
    merged = documentos.merge(prestamos_grouped, left_on="id_documento", right_index=True, how="left")

    merged["ultimo_prestamo"] = pd.to_datetime(merged["ultimo_prestamo"])
    merged["fecha_adquisicion"] = pd.to_datetime(merged["fecha_adquisicion"])

    merged["vida_util"] = (merged["ultimo_prestamo"] - merged["fecha_adquisicion"]).dt.days.fillna(0)
    merged["total_prestamos"] = merged["total_prestamos"].fillna(0)

    if campo not in merged.columns:
        raise ValueError(f"El campo '{campo}' no existe en los datos combinados para agrupamiento.")

    grouped = merged.groupby(campo).agg({"vida_util": "mean", "total_prestamos": "mean"}).reset_index()
    grouped = grouped.rename(columns={campo: "tipo"})
    return grouped.to_dict(orient="records")

def get_documentos_para_descartar(threshold_dias: int = 1800):
    documentos, _, prestamos, _ = load_data()
    prestamos_grouped = prestamos.groupby("id_documento").agg({"fecha_prestamo": "count"})
    prestamos_grouped.columns = ["total_prestamos"]
    merged = documentos.merge(prestamos_grouped, left_on="id_documento", right_index=True, how="left")

    merged["total_prestamos"] = merged["total_prestamos"].fillna(0)

    merged["fecha_adquisicion"] = pd.to_datetime(merged["fecha_adquisicion"])
    merged["antiguedad"] = (datetime.now() - merged["fecha_adquisicion"]).dt.days

    resultado = merged[(merged["antiguedad"] > threshold_dias) & (merged["total_prestamos"] <= 3)]
    return resultado[["id_documento", "titulo", "fecha_adquisicion", "total_prestamos", "antiguedad"]].to_dict(orient="records")


# --- KPI 3: Preferencias de préstamo ---
def get_recursos_mas_prestados(top_n: int = 10, desde: Optional[str] = None, hasta: Optional[str] = None):
    documentos, _, prestamos, _ = load_data()
    prestamos = filtrar_por_periodo(prestamos, "fecha_prestamo", desde, hasta)
    conteo = prestamos["id_documento"].value_counts().head(top_n).reset_index()
    conteo.columns = ["id_documento", "total"]
    merged = conteo.merge(documentos, on="id_documento", how="left")
    return merged[["id_documento", "titulo", "categoria", "tipo_recurso", "total"]].to_dict(orient="records")

def get_prestamos_por_categoria(campo: str = "categoria", desde: Optional[str] = None, hasta: Optional[str] = None):
    documentos, _, prestamos, _ = load_data()
    prestamos = filtrar_por_periodo(prestamos, "fecha_prestamo", desde, hasta)
    merged = prestamos.merge(documentos, on="id_documento", how="left")

    if campo not in merged.columns:
        raise ValueError(f"El campo '{campo}' no existe en los datos combinados para agrupamiento.")

    grouped = merged.groupby(campo).size().reset_index(name="total_prestamos")
    return grouped.to_dict(orient="records")

def get_prestamos_por_usuario(tipo_usuario: Optional[str] = None):
    _, usuarios, prestamos, _ = load_data()
    merged = prestamos.merge(usuarios, on="id_usuario", how="left")
    if tipo_usuario:
        merged = merged[merged["tipo_usuario"] == tipo_usuario]
    grouped = merged.groupby("tipo_usuario").size().reset_index(name="total_prestamos")
    return grouped.to_dict(orient="records")


# ================== NUEVOS KPIs DEL SISTEMA INTELIGENTE ==================
from app.data_loader import load_access_data, load_all_data

def get_kpi_ingresos_diarios(desde: Optional[str] = None, hasta: Optional[str] = None):
    """KPI 1: Total de ingresos por día"""
    accesos, _, _ = load_access_data()
    
    if desde:
        accesos = accesos[accesos['fecha_ingreso'] >= pd.to_datetime(desde)]
    if hasta:
        accesos = accesos[accesos['fecha_ingreso'] <= pd.to_datetime(hasta)]
    
    # Agrupar por fecha y contar ingresos exitosos
    ingresos_diarios = accesos[accesos['exitoso'] == True].groupby(
        accesos['fecha_ingreso'].dt.date
    ).size().reset_index(name='total_ingresos')
    
    ingresos_diarios['fecha'] = ingresos_diarios['fecha_ingreso'].astype(str)
    
    # Estadísticas adicionales
    promedio_diario = ingresos_diarios['total_ingresos'].mean()
    total_dias = len(ingresos_diarios)
    
    return {
        "ingresos_por_dia": ingresos_diarios[['fecha', 'total_ingresos']].to_dict(orient="records"),
        "promedio_diario": round(promedio_diario, 2),
        "total_dias_registrados": total_dias,
        "total_ingresos_periodo": int(ingresos_diarios['total_ingresos'].sum())
    }

def get_kpi_reconocimiento_facial():
    """KPI 2: Porcentaje de reconocimiento facial exitoso"""
    _, reconocimiento, _ = load_access_data()
    
    total_intentos = len(reconocimiento)
    exitosos = len(reconocimiento[reconocimiento['exitoso'] == True])
    fallidos = total_intentos - exitosos
    
    porcentaje_exitoso = (exitosos / total_intentos * 100) if total_intentos > 0 else 0
    
    # Análisis por rangos de confianza
    reconocimiento['rango_confianza'] = pd.cut(
        reconocimiento['confianza_porcentaje'], 
        bins=[0, 70, 85, 95, 100],
        labels=['Baja (<70%)', 'Media (70-85%)', 'Alta (85-95%)', 'Muy Alta (>95%)']
    )
    
    por_confianza = reconocimiento.groupby('rango_confianza')['exitoso'].agg(['count', 'sum']).reset_index()
    por_confianza['porcentaje_exito'] = (por_confianza['sum'] / por_confianza['count'] * 100).round(2)
    
    # Promedio de tiempo de procesamiento
    tiempo_promedio = reconocimiento['tiempo_procesamiento_ms'].mean()
    
    return {
        "porcentaje_exitoso": round(porcentaje_exitoso, 2),
        "total_intentos": total_intentos,
        "exitosos": exitosos,
        "fallidos": fallidos,
        "tiempo_procesamiento_promedio_ms": round(tiempo_promedio, 2),
        "analisis_por_confianza": por_confianza[['rango_confianza', 'count', 'porcentaje_exito']].to_dict(orient="records")
    }

def get_kpi_tiempo_permanencia():
    """KPI 3: Promedio de tiempo de permanencia"""
    accesos, _, _ = load_access_data()
    
    # Solo accesos exitosos con tiempo de permanencia válido
    accesos_validos = accesos[(accesos['exitoso'] == True) & (accesos['tiempo_permanencia_minutos'] > 0)]
    
    promedio_permanencia = accesos_validos['tiempo_permanencia_minutos'].mean()
    mediana_permanencia = accesos_validos['tiempo_permanencia_minutos'].median()
    
    # Análisis por rangos de tiempo
    accesos_validos['rango_tiempo'] = pd.cut(
        accesos_validos['tiempo_permanencia_minutos'],
        bins=[0, 60, 120, 240, 480, float('inf')],
        labels=['<1h', '1-2h', '2-4h', '4-8h', '>8h']
    )
    
    distribucion = accesos_validos['rango_tiempo'].value_counts().reset_index()
    distribucion.columns = ['rango_tiempo', 'cantidad']
    distribucion['porcentaje'] = (distribucion['cantidad'] / len(accesos_validos) * 100).round(2)
    
    # Top usuarios por tiempo promedio
    usuarios_tiempo = accesos_validos.groupby('id_usuario')['tiempo_permanencia_minutos'].agg(['mean', 'count']).reset_index()
    usuarios_tiempo = usuarios_tiempo[usuarios_tiempo['count'] >= 2]  # Al menos 2 visitas
    usuarios_tiempo = usuarios_tiempo.sort_values('mean', ascending=False).head(10)
    
    return {
        "promedio_minutos": round(promedio_permanencia, 2),
        "promedio_horas": round(promedio_permanencia / 60, 2),
        "mediana_minutos": round(mediana_permanencia, 2),
        "total_visitas_analizadas": len(accesos_validos),
        "distribucion_por_tiempo": distribucion.to_dict(orient="records"),
        "top_usuarios_tiempo": usuarios_tiempo.to_dict(orient="records")
    }

def get_kpi_alertas_automaticas():
    """KPI 4: Alertas automáticas generadas (por agente o ML)"""
    _, _, alertas = load_access_data()
    
    total_alertas = len(alertas)
    
    # Análisis por tipo de alerta
    por_tipo = alertas['tipo_alerta'].value_counts().reset_index()
    por_tipo.columns = ['tipo_alerta', 'cantidad']
    por_tipo['porcentaje'] = (por_tipo['cantidad'] / total_alertas * 100).round(2)
    
    # Análisis por nivel de prioridad
    por_prioridad = alertas['nivel_prioridad'].value_counts().reset_index()
    por_prioridad.columns = ['nivel_prioridad', 'cantidad']
    por_prioridad['porcentaje'] = (por_prioridad['cantidad'] / total_alertas * 100).round(2)
    
    # Análisis por generador
    por_generador = alertas['generado_por'].value_counts().reset_index()
    por_generador.columns = ['generado_por', 'cantidad']
    por_generador['porcentaje'] = (por_generador['cantidad'] / total_alertas * 100).round(2)
    
    # Estado de resolución
    por_estado = alertas['estado'].value_counts().reset_index()
    por_estado.columns = ['estado', 'cantidad']
    por_estado['porcentaje'] = (por_estado['cantidad'] / total_alertas * 100).round(2)
    
    # Alertas por día
    alertas['fecha'] = alertas['fecha_hora'].dt.date
    alertas_diarias = alertas.groupby('fecha').size().reset_index(name='total_alertas')
    alertas_diarias['fecha'] = alertas_diarias['fecha'].astype(str)
    
    # Tiempo promedio de resolución (solo alertas resueltas)
    alertas_resueltas = alertas[alertas['fecha_resolucion'].notna()]
    if len(alertas_resueltas) > 0:
        alertas_resueltas['tiempo_resolucion_horas'] = (
            alertas_resueltas['fecha_resolucion'] - alertas_resueltas['fecha_hora']
        ).dt.total_seconds() / 3600
        tiempo_promedio_resolucion = alertas_resueltas['tiempo_resolucion_horas'].mean()
    else:
        tiempo_promedio_resolucion = 0
    
    return {
        "total_alertas": total_alertas,
        "alertas_resueltas": len(alertas_resueltas),
        "porcentaje_resueltas": round(len(alertas_resueltas) / total_alertas * 100, 2) if total_alertas > 0 else 0,
        "tiempo_promedio_resolucion_horas": round(tiempo_promedio_resolucion, 2),
        "por_tipo": por_tipo.to_dict(orient="records"),
        "por_prioridad": por_prioridad.to_dict(orient="records"),
        "por_generador": por_generador.to_dict(orient="records"),
        "por_estado": por_estado.to_dict(orient="records"),
        "alertas_diarias": alertas_diarias.to_dict(orient="records")
    }

def get_dashboard_completo():
    """Dashboard integrado con todos los KPIs del sistema inteligente"""
    try:
        # KPIs originales de biblioteca
        estado_docs = get_kpi_estado_documentos()
        vida_util = get_kpi_vida_util()
        preferencia = get_kpi_preferencia()
        
        # Nuevos KPIs del sistema inteligente
        ingresos = get_kpi_ingresos_diarios()
        reconocimiento = get_kpi_reconocimiento_facial()
        permanencia = get_kpi_tiempo_permanencia()
        alertas = get_kpi_alertas_automaticas()
        
        return {
            "biblioteca_tradicional": {
                "estado_documentos": estado_docs,
                "vida_util": vida_util,
                "preferencias": preferencia[:5]  # Solo top 5
            },
            "sistema_inteligente": {
                "ingresos_diarios": ingresos,
                "reconocimiento_facial": reconocimiento,
                "tiempo_permanencia": permanencia,
                "alertas_automaticas": alertas
            },
            "resumen_ejecutivo": {
                "total_documentos": len(estado_docs),
                "promedio_vida_util_dias": vida_util.get("promedio_dias_vida_util", 0),
                "ingresos_hoy": ingresos["ingresos_por_dia"][-1]["total_ingresos"] if ingresos["ingresos_por_dia"] else 0,
                "eficiencia_reconocimiento": reconocimiento["porcentaje_exitoso"],
                "tiempo_promedio_visita_horas": permanencia["promedio_horas"],
                "alertas_pendientes": len([a for a in alertas["por_estado"] if a["estado"] in ["Abierto", "En Proceso"]])
            }
        }
    except Exception as e:
        return {
            "error": f"Error al generar dashboard completo: {str(e)}",
            "fallback": {
                "estado_documentos": get_kpi_estado_documentos(),
                "vida_util": get_kpi_vida_util(),
                "preferencias": get_kpi_preferencia()[:5]
            }
        }