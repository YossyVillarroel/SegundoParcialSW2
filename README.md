# 📚 Sistema de Gestión de Biblioteca - Microservicios

> Sistema inteligente de gestión bibliotecaria con IA, ML, WhatsApp Bot y Business Intelligence

**Universidad**: UAGRM - FICCT - Ingeniería en Sistemas  
**Materia**: Sistemas de Información II  
**Docente**: ING. ROLANDO ANTONIO MARTÍNEZ CANEDO  
**Grupo**: N.° 6

---

## 👥 Equipo

- **ALVAREZ LIJERON ABEL**
- **PINHEIRO SOSSA HUGO ESTEBAN**
- **YANMA VILLARROEL YOSSY CARMELITA**

---

## 📋 Tabla de Contenidos

- [Descripción del Sistema](#-descripción-del-sistema)
- [Características Principales](#-características-principales)
- [Arquitectura](#-arquitectura)
- [Requisitos Previos](#-requisitos-previos)
- [Instalación y Ejecución](#-instalación-y-ejecución)
- [Acceso a Microservicios](#-acceso-a-microservicios)
- [Configuración Adicional](#-configuración-adicional)
- [Funcionalidades](#-funcionalidades)
- [Tecnologías Utilizadas](#-tecnologías-utilizadas)
- [Troubleshooting](#-troubleshooting)

---

## 📖 Descripción del Sistema

Sistema completo de gestión bibliotecaria que integra **5 microservicios** desarrollados en diferentes tecnologías, con capacidades de:

- ✅ Gestión de usuarios, libros y préstamos
- ✅ Control de accesos con QR
- ✅ Notificaciones automáticas (Email + WhatsApp)
- ✅ Agente inteligente con procesamiento de lenguaje natural
- ✅ Business Intelligence con dashboards y KPIs
- ✅ Machine Learning para detección de anomalías
- ✅ Aplicación móvil multiplataforma

---

## ✨ Características Principales

### 🎯 Funcionalidades Core

- **CRUD Completo**: Usuarios, Miembros, Libros, Préstamos, Accesos
- **Autenticación JWT**: Sistema seguro de login
- **GraphQL + REST**: Doble API para máxima flexibilidad
- **Control de Accesos QR**: Generación y escaneo de códigos QR
- **Gestión de Préstamos**: Con cálculo automático de multas

### 🤖 Inteligencia Artificial

- **Agente Conversacional**: Responde consultas por WhatsApp
- **ML Supervisado**: Predicción de patrones de uso
- **ML No Supervisado**: Detección de anomalías en accesos
- **NLP**: Procesamiento de lenguaje natural para consultas

### 📊 Business Intelligence

- **Dashboard Interactivo**: Visualización de KPIs en tiempo real
- **Métricas Avanzadas**: Análisis de préstamos, accesos y usuarios
- **Reportes Automáticos**: Generación de informes periódicos
- **Alertas Inteligentes**: Notificaciones de anomalías

### 📧 Notificaciones Automáticas

- **Email**: Confirmación de préstamos, recordatorios, alertas
- **WhatsApp Bot**: Consultas 24/7 sobre libros, préstamos y horarios
- **Notificaciones Push**: Alertas en tiempo real

---

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────────────────────────┐
│                    CAPA DE PRESENTACIÓN                      │
├──────────────────────────┬──────────────────────────────────┤
│   biblioteca-front       │        Biblio_app                │
│   (Angular 17)           │        (Flutter)                 │
│   Puerto: 4200           │        Móvil iOS/Android         │
└──────────────────────────┴──────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                 CAPA DE MICROSERVICIOS                       │
├──────────────┬──────────────────┬──────────────────────────┤
│ biblio-back  │  Biblio_KPIs     │  notificaciones-service  │
│ (Spring Boot)│  (FastAPI)       │  (Node.js + Express)     │
│ Puerto: 8080 │  Puerto: 8000    │  Puerto: 8001            │
│              │                  │                          │
│ • REST API   │ • Dashboard BI   │ • Email (Nodemailer)     │
│ • GraphQL    │ • ML Models      │ • WhatsApp (web.js)      │
│ • JWT Auth   │ • KPIs           │ • Agente IA (LangChain)  │
│ • JPA/MySQL  │ • Analytics      │ • NLP                    │
└──────────────┴──────────────────┴──────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                      CAPA DE DATOS                           │
├────────────────┬────────────────┬───────────────────────────┤
│ MySQL          │ MongoDB        │ PostgreSQL                │
│ Puerto: 3306   │ Puerto: 27017  │ Puerto: 5432              │
│                │                │                           │
│ • Usuarios     │ • Logs         │ • Analytics               │
│ • Libros       │ • KPIs         │ • Reportes                │
│ • Préstamos    │ • Métricas ML  │ • Data Warehouse          │
│ • Accesos      │ • Interacciones│ (Opcional)                │
└────────────────┴────────────────┴───────────────────────────┘
```

---

## 📦 Requisitos Previos

### Software Obligatorio

1. **Docker Desktop** (v20.10+)
   - Descargar: https://www.docker.com/products/docker-desktop
   - Asegúrate de que esté corriendo antes de iniciar

2. **Git**
   - Descargar: https://git-scm.com/downloads

3. **Cuenta Gmail** (para notificaciones)
   - Necesaria para configurar el servicio de emails

### Verificar Instalación

```powershell
docker --version
docker-compose --version
git --version
```

---

## 🚀 Instalación y Ejecución

### 1. Clonar el Repositorio

```powershell
git clone https://github.com/tu-usuario/SW2-P2.git
cd SW2-P2
```

### 2. Configurar Variables de Entorno

Crear archivo `.env` en la raíz del proyecto:

```env
# Email Configuration (Gmail)
EMAIL_USER=tu-email@gmail.com
EMAIL_PASS=tu-app-password-aqui

# Agent Configuration
AGENT_NAME=BiblioBot
```

> **Nota**: Para obtener el App Password de Gmail, sigue la [Guía de Configuración de Gmail](#-configuración-de-gmail)

### 3. Iniciar el Sistema

```powershell
# Construir e iniciar todos los servicios
docker-compose up --build

# O en segundo plano
docker-compose up -d --build
```

**Primera vez**: La construcción tomará 10-15 minutos.

### 4. Verificar que Todo Esté Corriendo

```powershell
docker-compose ps
```

Deberías ver 7 contenedores corriendo:
- ✅ biblio-back
- ✅ biblio-kpis
- ✅ notificaciones-service
- ✅ biblioteca-front
- ✅ biblioteca-mysql
- ✅ biblioteca-mongo
- ✅ biblioteca-postgres

### 5. Detener el Sistema

```powershell
# Detener servicios
docker-compose down

# Detener y eliminar volúmenes (resetear BDs)
docker-compose down -v
```

---

## 🌐 Acceso a Microservicios

Una vez iniciado el sistema, accede a los servicios desde tu navegador:

### Interfaces Web

| Servicio | URL | Descripción |
|----------|-----|-------------|
| **Frontend Angular** | http://localhost:4200 | Interfaz principal del sistema |
| **Dashboard BI/KPIs** | http://localhost:8000 | Business Intelligence y Analytics |
| **WhatsApp QR** | http://localhost:8001/whatsapp.html | Interfaz para conectar WhatsApp Bot |

### APIs

| API | URL | Documentación |
|-----|-----|---------------|
| **REST API** | http://localhost:8080/api | Backend principal |
| **GraphQL** | http://localhost:8080/graphql | API GraphQL |
| **KPIs API** | http://localhost:8000/api | Endpoints de analytics |
| **Notificaciones API** | http://localhost:8001/api | Email y WhatsApp |

### Endpoints Principales

#### Backend (biblio-back)

```
GET    /api/libro                    # Listar libros
GET    /api/libro/{id}               # Obtener libro
POST   /api/libro                    # Crear libro
PUT    /api/libro/{id}               # Actualizar libro
DELETE /api/libro/{id}               # Eliminar libro

GET    /api/prestamo                 # Listar préstamos
POST   /api/prestamo                 # Crear préstamo
PUT    /api/prestamo/{id}            # Actualizar préstamo

GET    /api/acceso-biblioteca        # Listar accesos
POST   /api/acceso-biblioteca        # Registrar acceso

POST   /api/auth/login               # Login
POST   /api/auth/register            # Registro
```

#### KPIs (Biblio_KPIs)

```
GET    /                             # Dashboard principal
GET    /kpi/ingresos-diarios         # KPI de ingresos
GET    /kpi/prestamos-activos        # Préstamos activos
GET    /ia/anomalias-ml              # Detección de anomalías
POST   /ia/consulta-langchain        # Consulta al agente IA
```

#### Notificaciones

```
GET    /health                       # Health check
POST   /api/email/enviar             # Enviar email
GET    /api/whatsapp/status          # Estado de WhatsApp
POST   /api/whatsapp/send            # Enviar mensaje WhatsApp
POST   /api/agente/consulta          # Consulta al agente
```

---

## ⚙️ Configuración Adicional

### 📧 Configuración de Gmail

Para que el sistema pueda enviar emails, necesitas configurar una **App Password** de Gmail:

#### Paso 1: Activar Verificación en 2 Pasos

1. Ve a https://myaccount.google.com/
2. Click en **"Seguridad"**
3. Busca **"Verificación en 2 pasos"**
4. Actívala (te pedirá tu número de teléfono)

#### Paso 2: Crear App Password

1. Regresa a **"Seguridad"**
2. Busca **"Contraseñas de aplicaciones"**
3. Selecciona **"Correo"** y **"Otro (nombre personalizado)"**
4. Escribe: **"Biblioteca Sistema"**
5. Click en **"Generar"**

#### Paso 3: Copiar la Contraseña

1. Google mostrará una contraseña de 16 caracteres
2. Cópiala (sin espacios)
3. Pégala en el archivo `.env`:

```env
EMAIL_USER=tu-email@gmail.com
EMAIL_PASS=abcdefghijklmnop
```

### 📱 Conectar WhatsApp Bot

#### Opción 1: Interfaz Web (Recomendado)

1. Inicia el sistema: `docker-compose up`
2. Abre http://localhost:8001/whatsapp.html
3. Escanea el QR con WhatsApp
4. ¡Listo! El bot está conectado

#### Opción 2: Desde Logs

```powershell
# Ver logs del servicio
docker-compose logs -f notificaciones-service

# Escanea el QR ASCII que aparece
# Abre WhatsApp → Dispositivos vinculados → Vincular dispositivo
```

#### Probar el Bot

Envía un mensaje desde otro número:

```
Hola
```

El bot responderá con las opciones disponibles:

- 📚 Buscar libro [título/autor]
- 📊 Historial de accesos
- 📖 Préstamos activos
- 🕐 Horario de atención
- ❓ Ayuda

---

## 🎯 Funcionalidades

### 1. Gestión de Biblioteca

- ✅ CRUD de Libros (título, autor, categoría, disponibilidad)
- ✅ CRUD de Usuarios y Miembros
- ✅ Gestión de Préstamos con fechas y multas
- ✅ Control de Accesos con QR
- ✅ Autenticación y autorización JWT

### 2. Notificaciones Automáticas

- ✅ **Email al crear préstamo**: Confirmación con detalles
- ✅ **Email al actualizar préstamo**: Cambios de estado
- ✅ **Email al devolver**: Confirmación de devolución (con multa si aplica)
- ✅ **Email de anomalías**: Alertas de ML

### 3. WhatsApp Bot

- ✅ Consultas de libros por título/autor
- ✅ Ver historial de accesos
- ✅ Ver préstamos activos
- ✅ Consultar horarios
- ✅ Respuestas automáticas 24/7

### 4. Business Intelligence

- ✅ Dashboard con KPIs en tiempo real
- ✅ Gráficos de préstamos por período
- ✅ Análisis de accesos a biblioteca
- ✅ Métricas de uso de libros
- ✅ Reportes exportables

### 5. Machine Learning

- ✅ **ML Supervisado**: Predicción de demanda de libros
- ✅ **ML No Supervisado**: Detección de anomalías en accesos
- ✅ **Isolation Forest**: Identificación de patrones anormales
- ✅ **Alertas automáticas**: Notificación de anomalías críticas

### 6. Aplicación Móvil

- ✅ Escaneo de QR para accesos
- ✅ Consulta de libros disponibles
- ✅ Ver préstamos activos
- ✅ Historial de accesos
- ✅ Notificaciones push

---

## 🛠️ Tecnologías Utilizadas

### Backend

| Tecnología | Uso |
|------------|-----|
| **Java 17 + Spring Boot** | Backend transaccional principal |
| **Python 3.11 + FastAPI** | Analytics, ML y BI |
| **Node.js + Express** | Notificaciones y agente IA |
| **GraphQL** | API alternativa a REST |
| **JWT** | Autenticación y autorización |

### Frontend

| Tecnología | Uso |
|------------|-----|
| **Angular 17** | Interfaz web principal |
| **Flutter** | Aplicación móvil iOS/Android |
| **TypeScript** | Lenguaje principal frontend |
| **Dart** | Lenguaje para Flutter |

### Bases de Datos

| Base de Datos | Uso |
|---------------|-----|
| **MySQL 8.0** | Datos transaccionales (usuarios, libros, préstamos) |
| **MongoDB 7** | Logs, KPIs y métricas de ML |
| **PostgreSQL 15** | Analytics y data warehouse (opcional) |

### IA y ML

| Tecnología | Uso |
|------------|-----|
| **LangChain** | Framework para agente conversacional |
| **scikit-learn** | Modelos de Machine Learning |
| **Isolation Forest** | Detección de anomalías |
| **FakeListLLM** | Simulación de LLM para agente |

### Notificaciones

| Tecnología | Uso |
|------------|-----|
| **Nodemailer** | Envío de emails |
| **whatsapp-web.js** | Bot de WhatsApp |
| **qrcode** | Generación de códigos QR |

### DevOps

| Tecnología | Uso |
|------------|-----|
| **Docker** | Containerización |
| **Docker Compose** | Orquestación de servicios |
| **Maven** | Build de Java |
| **npm** | Gestión de paquetes Node.js |
| **pip** | Gestión de paquetes Python |

---

## 🧪 Probar el Sistema

### Probar Backend (REST)

```powershell
# Listar libros
curl http://localhost:8080/api/libro

# Listar usuarios
curl http://localhost:8080/api/usuario

# Listar préstamos
curl http://localhost:8080/api/prestamo
```

### Probar GraphQL

```powershell
# Query de ejemplo
curl -X POST http://localhost:8080/graphql \
  -H "Content-Type: application/json" \
  -d '{"query": "{ libros { id titulo autor disponible } }"}'
```

### Probar Analytics

```powershell
# Dashboard
curl http://localhost:8000/

# KPIs
curl http://localhost:8000/kpi/ingresos-diarios
```

### Probar Notificaciones

```powershell
# Health check
curl http://localhost:8001/health

# Enviar email de prueba
curl -X POST http://localhost:8001/api/email/enviar \
  -H "Content-Type: application/json" \
  -d '{
    "destinatario": "tu-email@gmail.com",
    "asunto": "Prueba",
    "mensaje": "¡Funciona!"
  }'
```

---

## 🐛 Troubleshooting

### Problema: Docker no inicia

**Solución**:
```powershell
# Reiniciar Docker Desktop
# Luego limpiar todo
docker system prune -a
docker-compose up --build
```

### Problema: Puerto ya en uso

**Error**: `port is already allocated`

**Solución**:
```powershell
# Ver qué usa el puerto
netstat -ano | findstr :8080

# Matar el proceso o cambiar puerto en docker-compose.yml
```

### Problema: Email no se envía

**Causas comunes**:
1. App Password incorrecto
2. Verificación en 2 pasos no activada
3. Gmail bloqueó el acceso

**Solución**:
```powershell
# Ver logs
docker-compose logs notificaciones-service | Select-String "error"

# Verificar .env
cat .env
```

### Problema: WhatsApp no conecta

**Solución**:
```powershell
# Eliminar sesión anterior
docker-compose down -v
docker-compose up --build

# Escanear QR nuevamente en http://localhost:8001/whatsapp.html
```

### Problema: Base de datos vacía

**Solución**:
```powershell
# Verificar que los seeders se ejecutaron
docker-compose logs biblio-back | Select-String "data.sql"

# Ver datos en MySQL
docker exec -it biblioteca-mysql mysql -uroot -proot biblioteca_db -e "SELECT COUNT(*) FROM libro;"
```

### Problema: Servicio no responde

**Solución**:
```powershell
# Ver estado de contenedores
docker-compose ps

# Ver logs del servicio
docker-compose logs [nombre-servicio]

# Reiniciar servicio específico
docker-compose restart [nombre-servicio]
```

---

## 📊 Datos de Prueba

El sistema incluye **seeders automáticos** con datos realistas de Santa Cruz, Bolivia:

- ✅ **50 Usuarios** con emails bolivianos
- ✅ **50 Miembros** con direcciones de Santa Cruz
- ✅ **100 Libros** de diversas categorías
- ✅ **30 Préstamos** (activos y devueltos)
- ✅ **40 Accesos** a la biblioteca

Los datos se cargan automáticamente al iniciar el sistema por primera vez.

---

## 📄 Licencia

Proyecto académico - Universidad Autónoma Gabriel René Moreno  
Uso educativo - Segundo Parcial SW2

---

## 🆘 Soporte

¿Problemas? Contacta al equipo:

- Abel Alvarez Lijeron
- Hugo Esteban Pinheiro Sossa
- Yossy Carmelita Yanma Villarroel

---

**Última actualización**: Diciembre 2024  
**Versión**: 2.0.0  
**Estado**: ✅ Producción
