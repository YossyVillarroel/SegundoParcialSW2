# Ejemplo de configuración para producción
# Copia este archivo como config.py y modifica según tu entorno

# Configuración del servidor
HOST = "0.0.0.0"  # Para producción, usar 0.0.0.0 para escuchar en todas las interfaces
PORT = 8000
DEBUG = False

# URLs base para desarrollo/producción
BASE_URL = f"http://{HOST}:{PORT}"

# Para HTTPS en producción:
# HOST = "tu-dominio.com"
# PORT = 443
# BASE_URL = f"https://{HOST}"

# Configuración CORS - Agregar dominios permitidos
CORS_ORIGINS = [
    "http://localhost:3000",
    "http://localhost:8000", 
    "http://127.0.0.1:8000",
    "http://0.0.0.0:8000",
    # Para producción agregar:
    # "https://tu-dominio.com",
    # "https://www.tu-dominio.com",
]

# Configuración de archivos estáticos
STATIC_DIR = "static"
STATIC_URL_PATH = "/static"

# Configuración de datos
DATA_DIR = "data"

# Ejemplos de configuración por entorno:

# DESARROLLO LOCAL
# HOST = "127.0.0.1"
# PORT = 8000
# DEBUG = True

# SERVIDOR DE DESARROLLO
# HOST = "0.0.0.0"
# PORT = 8080
# DEBUG = True

# PRODUCCIÓN
# HOST = "0.0.0.0"
# PORT = 80 (o 443 para HTTPS)
# DEBUG = False