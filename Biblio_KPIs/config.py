import os

# Configuración del servidor
# Usar variables de entorno para flexibilidad local/cloud
PUBLIC_HOST = os.getenv('PUBLIC_HOST', '0.0.0.0')
PORT = int(os.getenv('PORT', '8000'))  # Cambiado de 8010 a 8000 para Docker

# URL del backend (biblio-back)
BIBLIO_BACK_URL = os.getenv('BIBLIO_BACK_URL', 'http://localhost:8080')

# Configuración de CORS
# Permitir orígenes dinámicos basados en variables de entorno
ALLOWED_ORIGINS = [
    'http://localhost:4200',
    'http://127.0.0.1:4200',
    'http://localhost:8000',
    'http://127.0.0.1:8000',
    'http://0.0.0.0:8000',
]

# Agregar origen público si está configurado
if os.getenv('PUBLIC_URL'):
    public_url = os.getenv('PUBLIC_URL')
    ALLOWED_ORIGINS.extend([
        f'http://{public_url}',
        f'https://{public_url}',
    ])

# Configuración de base de datos
DATABASE_CONFIG = {
    'postgres': {
        'url': os.environ['POSTGRES_URL'],
    },
    'mongo': {
        'url': os.environ['MONGO_URL'],
    }
}

# Configuración de archivos
DATA_DIR = os.path.join(os.path.dirname(__file__), 'data')
CSV_DIR = os.path.join(DATA_DIR, 'csv')

# Crear directorios si no existen
os.makedirs(CSV_DIR, exist_ok=True)
