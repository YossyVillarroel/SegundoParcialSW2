# app/schema.py
import strawberry
from typing import List, Optional
from .dashboards import (
    get_kpi_vida_util,
    get_kpi_estado_documentos,
    get_kpi_preferencia,
)

# --- Tipo de dato para KPI 1: Vida útil de documentos ---
@strawberry.type
class KPIVidaUtil:
    promedio_dias_vida_util: float

    @strawberry.field
    def promedio_dias_vida_util_redondeado(self) -> float:
        """Retorna el promedio redondeado a 2 decimales"""
        return round(self.promedio_dias_vida_util, 2)

# --- Tipo de dato para KPI 2: Estado de documentos ---
@strawberry.type
class EstadoDocumento:
    estado: str
    cantidad: int
    porcentaje: float

    @strawberry.field
    def porcentaje_formateado(self) -> str:
        """Retorna el porcentaje formateado con símbolo %"""
        return f"{self.porcentaje:.1f}%"

# --- Tipo de dato para KPI 3: Preferencias de préstamo ---
@strawberry.type
class PreferenciaPrestamo:
    tipo_recurso: str
    categoria: Optional[str]
    total_prestamos: int
    porcentaje: float

    @strawberry.field
    def porcentaje_formateado(self) -> str:
        """Retorna el porcentaje formateado con símbolo %"""
        return f"{self.porcentaje:.1f}%"

# --- Input types para filtros ---
@strawberry.input
class FiltroEstado:
    estados: Optional[List[str]] = None

@strawberry.input
class FiltroPreferencia:
    categorias: Optional[List[str]] = None

# --- Query principal ---
@strawberry.type
class Query:
    @strawberry.field
    def vida_util(self) -> KPIVidaUtil:
        """Obtiene el KPI de vida útil promedio de documentos"""
        try:
            result = get_kpi_vida_util()
            return KPIVidaUtil(promedio_dias_vida_util=result["promedio_dias_vida_util"])
        except Exception as e:
            raise Exception(f"Error al obtener vida útil: {str(e)}")

    @strawberry.field
    def estado_documentos(
        self,
        filtro_estado: Optional[FiltroEstado] = None
    ) -> List[EstadoDocumento]:
        """Obtiene el KPI del estado de los documentos"""
        try:
            resultados = get_kpi_estado_documentos()
            estados_doc = []

            def process_resultados_estado(data):
                nonlocal estados_doc
                if isinstance(data, dict):
                    total = sum(data.values())
                    for estado, cantidad in data.items():
                        porcentaje = (cantidad / total * 100) if total > 0 else 0
                        estados_doc.append(EstadoDocumento(
                            estado=str(estado),
                            cantidad=int(cantidad),
                            porcentaje=float(porcentaje)
                        ))
                elif isinstance(data, list):
                    for item in data:
                        if not isinstance(item, dict):
                            raise Exception(f"Expected dict in list, got {type(item)}: {item}")
                        estados_doc.append(EstadoDocumento(
                            estado=str(item.get("estado")),
                            cantidad=int(item.get("cantidad", 0)),
                            porcentaje=float(item.get("porcentaje", 0.0))
                        ))
                elif isinstance(data, str):
                    import json
                    parsed = json.loads(data)
                    process_resultados_estado(parsed)
                else:
                    raise Exception(f"Unexpected return type: {type(data)}")

            process_resultados_estado(resultados)

            if filtro_estado and filtro_estado.estados:
                estados_doc = [
                    doc for doc in estados_doc
                    if doc.estado in filtro_estado.estados
                ]

            return estados_doc

        except Exception as e:
            raise Exception(f"Error al obtener estado documentos: {str(e)}")

    @strawberry.field
    def preferencia_prestamos(
        self,
        limite: Optional[int] = None,
        filtro_preferencia: Optional[FiltroPreferencia] = None
    ) -> List[PreferenciaPrestamo]:
        """Obtiene el KPI de preferencias de préstamo"""
        try:
            resultados = get_kpi_preferencia()
            print(f"DEBUG - Tipo de resultados: {type(resultados)}")
            print(f"DEBUG - Contenido de resultados: {resultados}")

            preferencias_dict = {}

            def process_preferencias(data):
                nonlocal preferencias_dict
                if isinstance(data, dict):
                    for tipo_recurso, total_prestamos in data.items():
                        key = (str(tipo_recurso), None)
                        preferencias_dict[key] = preferencias_dict.get(key, 0) + int(total_prestamos)

                elif isinstance(data, list):
                    for item in data:
                        if not isinstance(item, dict):
                            raise Exception(f"Expected dict in list, got {type(item)}: {item}")
                        tipo_recurso = str(item.get("tipo_recurso", item.get("tipo", item.get("recurso", item.get("categoria", "Desconocido")))))
                        categoria = str(item.get("categoria")) if "categoria" in item else None
                        total_prestamos = int(item.get("total_prestamos", item.get("cantidad", item.get("total", 1))))
                        key = (tipo_recurso, categoria)
                        preferencias_dict[key] = preferencias_dict.get(key, 0) + total_prestamos

                elif isinstance(data, str):
                    import json
                    parsed = json.loads(data)
                    process_preferencias(parsed)
                else:
                    raise Exception(f"Unexpected return type: {type(data)}")

            process_preferencias(resultados)

            total_general = sum(preferencias_dict.values())
            preferencias = [
                PreferenciaPrestamo(
                    tipo_recurso=key[0],
                    categoria=key[1],
                    total_prestamos=valor,
                    porcentaje=(valor / total_general * 100) if total_general > 0 else 0
                )
                for key, valor in preferencias_dict.items()
            ]

            # Aplicar filtro
            if filtro_preferencia and filtro_preferencia.categorias:
                preferencias = [
                    p for p in preferencias
                    if p.categoria and any(cat.lower() == p.categoria.lower() for cat in filtro_preferencia.categorias)
                ]

            # Ordenar y limitar
            preferencias.sort(key=lambda x: x.total_prestamos, reverse=True)
            if limite:
                preferencias = preferencias[:limite]

            return preferencias

        except Exception as e:
            raise Exception(f"Error al obtener preferencias: {str(e)}")

# --- Schema final ---
schema = strawberry.Schema(query=Query)
