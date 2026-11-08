#!/usr/bin/env python3
"""
Script de configuración rápida para el sistema BI
Ayuda a configurar el host y puerto según el entorno
"""

import os
import sys

def create_config(host="127.0.0.1", port=8000, debug=True, cors_origins=None, public_host=None):
    """Crea el archivo config.py con los parámetros especificados"""
    
    if cors_origins is None:
        cors_origins = [
            f"http://localhost:{port}",
            f"http://127.0.0.1:{port}",
        ]
        if host not in ["127.0.0.1", "localhost"]:
            cors_origins.append(f"http://{host}:{port}")
        if public_host and public_host != host:
            cors_origins.append(f"http://{public_host}:{port}")
    
    # Si hay IP pública diferente, configurarla
    public_config = ""
    base_url_host = host
    if public_host and public_host != host:
        public_config = f'\n# IP pública para el frontend (la que ve el navegador)\nPUBLIC_HOST = "{public_host}"\n'
        base_url_host = public_host
    
    config_content = f'''# Configuración generada automáticamente
# Modificar según necesidades

# Configuración del servidor
HOST = "{host}"  # IP donde escucha el servidor
PORT = {port}
DEBUG = {debug}{public_config}

# URLs base
BASE_URL = f"http://{base_url_host}:{{PORT}}"

# Configuración CORS
CORS_ORIGINS = {cors_origins}

# Configuración de archivos estáticos
STATIC_DIR = "static"
STATIC_URL_PATH = "/static"

# Configuración de datos
DATA_DIR = "data"
'''
    
    with open("config.py", "w", encoding="utf-8") as f:
        f.write(config_content)
    
    print(f"✅ Archivo config.py creado exitosamente")
    print(f"🌐 Host servidor: {host}")
    if public_host and public_host != host:
        print(f"🌍 IP pública: {public_host}")
        print(f"� URL acceso: http://{public_host}:{port}")
    else:
        print(f"🔗 URL acceso: http://{host}:{port}")
    print(f"🔌 Puerto: {port}")
    print(f"🐛 Debug: {debug}")

def main():
    """Función principal del script"""
    print("🔧 Configurador del Sistema BI de Biblioteca")
    print("=" * 50)
    
    # Detectar entorno
    print("\nSelecciona el entorno:")
    print("1. Desarrollo local (127.0.0.1:8000)")
    print("2. Desarrollo en red (0.0.0.0:8000)")
    print("3. Producción (0.0.0.0:80)")
    print("4. Servidor en la nube (con IP pública)")
    print("5. Configuración personalizada")
    
    try:
        choice = input("\nOpción (1-5): ").strip()
        
        if choice == "1":
            create_config("127.0.0.1", 8000, True)
        elif choice == "2":
            create_config("0.0.0.0", 8000, True)
        elif choice == "3":
            create_config("0.0.0.0", 80, False)
        elif choice == "4":
            public_ip = input("IP pública del servidor: ").strip()
            port = int(input("Puerto (default: 8000): ").strip() or "8000")
            create_config("0.0.0.0", port, False, public_host=public_ip)
        elif choice == "5":
            host = input("Host (default: 127.0.0.1): ").strip() or "127.0.0.1"
            port = int(input("Puerto (default: 8000): ").strip() or "8000")
            debug = input("¿Modo debug? (y/N): ").strip().lower() == 'y'
            public_ip = input("IP pública (opcional, dejar vacío si es igual al host): ").strip()
            public_host = public_ip if public_ip else None
            create_config(host, port, debug, public_host=public_host)
        else:
            print("❌ Opción inválida")
            sys.exit(1)
            
    except KeyboardInterrupt:
        print("\n❌ Configuración cancelada")
        sys.exit(1)
    except ValueError as e:
        print(f"❌ Error en los datos ingresados: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()