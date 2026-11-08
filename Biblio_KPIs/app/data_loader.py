import pandas as pd

def load_data():
    """Carga los datos básicos de biblioteca"""
    documentos = pd.read_csv("data/documentos.csv")
    usuarios = pd.read_csv("data/usuarios.csv")
    prestamos = pd.read_csv("data/prestamos.csv")
    estados = pd.read_csv("data/estados_documento.csv")
    return documentos, usuarios, prestamos, estados

def load_access_data():
    """Carga los datos del sistema de control de acceso inteligente"""
    accesos = pd.read_csv("data/accesos_biblioteca.csv")
    reconocimiento = pd.read_csv("data/reconocimiento_facial.csv")
    alertas = pd.read_csv("data/alertas_sistema.csv")
    
    # Conversión de tipos de datos
    accesos['fecha_ingreso'] = pd.to_datetime(accesos['fecha_ingreso'])
    accesos['fecha_salida'] = pd.to_datetime(accesos['fecha_salida'])
    accesos['hora_ingreso'] = pd.to_datetime(accesos['hora_ingreso'], format='%H:%M:%S').dt.time
    accesos['hora_salida'] = pd.to_datetime(accesos['hora_salida'], format='%H:%M:%S').dt.time
    
    reconocimiento['fecha_hora'] = pd.to_datetime(reconocimiento['fecha_hora'])
    alertas['fecha_hora'] = pd.to_datetime(alertas['fecha_hora'])
    alertas['fecha_resolucion'] = pd.to_datetime(alertas['fecha_resolucion'])
    
    return accesos, reconocimiento, alertas

def load_all_data():
    """Carga todos los datos del sistema"""
    documentos, usuarios, prestamos, estados = load_data()
    accesos, reconocimiento, alertas = load_access_data()
    return documentos, usuarios, prestamos, estados, accesos, reconocimiento, alertas
