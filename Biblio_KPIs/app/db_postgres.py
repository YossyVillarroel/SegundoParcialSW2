# app/db_postgres.py
"""
Integración con PostgreSQL para datos analíticos
"""
from sqlalchemy import create_engine, Column, Integer, String, Float, DateTime, Boolean
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
import os
from datetime import datetime

# URL de conexión desde variable de entorno
DATABASE_URL = os.environ["POSTGRES_URL"]

# Crear engine
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# ==================== MODELOS ====================

class AccesoLog(Base):
    """Registro de accesos para análisis"""
    __tablename__ = "accesos_log"
    
    id = Column(Integer, primary_key=True, index=True)
    usuario_id = Column(Integer, index=True)
    fecha_ingreso = Column(DateTime)
    hora_ingreso = Column(String(10))
    hora_salida = Column(String(10))
    tiempo_permanencia_minutos = Column(Integer)
    exitoso = Column(Boolean, default=True)
    metodo_acceso = Column(String(50))
    created_at = Column(DateTime, default=datetime.now)

class MetricaDiaria(Base):
    """Métricas agregadas por día"""
    __tablename__ = "metricas_diarias"
    
    id = Column(Integer, primary_key=True, index=True)
    fecha = Column(DateTime, unique=True, index=True)
    total_ingresos = Column(Integer, default=0)
    promedio_permanencia = Column(Float, default=0.0)
    reconocimientos_exitosos = Column(Integer, default=0)
    reconocimientos_fallidos = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.now)

# ==================== FUNCIONES ====================

def init_db():
    """Inicializar base de datos (crear tablas)"""
    try:
        Base.metadata.create_all(bind=engine)
        print("✅ Tablas de PostgreSQL creadas exitosamente")
        return True
    except Exception as e:
        print(f"❌ Error creando tablas PostgreSQL: {e}")
        return False

def get_db():
    """Obtener sesión de base de datos"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def guardar_acceso(acceso_data: dict):
    """Guardar un acceso en PostgreSQL"""
    db = SessionLocal()
    try:
        acceso = AccesoLog(**acceso_data)
        db.add(acceso)
        db.commit()
        db.refresh(acceso)
        return acceso
    except Exception as e:
        db.rollback()
        print(f"Error guardando acceso: {e}")
        return None
    finally:
        db.close()

def obtener_accesos_recientes(limite=100):
    """Obtener accesos recientes"""
    db = SessionLocal()
    try:
        accesos = db.query(AccesoLog).order_by(AccesoLog.fecha_ingreso.desc()).limit(limite).all()
        return accesos
    finally:
        db.close()

def guardar_metrica_diaria(metrica_data: dict):
    """Guardar métrica diaria"""
    db = SessionLocal()
    try:
        metrica = MetricaDiaria(**metrica_data)
        db.add(metrica)
        db.commit()
        db.refresh(metrica)
        return metrica
    except Exception as e:
        db.rollback()
        print(f"Error guardando métrica: {e}")
        return None
    finally:
        db.close()

# Inicializar al importar
init_db()
