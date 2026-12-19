# Automatización con n8n (`automatizaciones-n8n/`)

Esta carpeta contiene la configuración Docker y los 2 pipelines JSON importables de **n8n** para automatizar el monitoreo de ocupación y la generación/descarga de reportes ejecutivos con IA desde MS3 (`analitica-reportes`).

## 1. Levantar n8n en local

```powershell
cd automatizaciones-n8n
Copy-Item .env.example .env
docker compose -f docker-compose.n8n.yml up -d
```

Abre `http://localhost:5678` y crea tu cuenta local inicial de n8n.

## 2. Importar los 2 workflows JSON

En la interfaz web de n8n (`http://localhost:5678`):
1. Haz clic en **Add workflow** → menú `...` (arriba a la derecha) → **Import from File...**
2. Importa [workflow-monitoreo-ocupacion.json](./workflow-monitoreo-ocupacion.json) y actívalo (**Active = ON**).
3. Repite el paso para importar [workflow-reportes-automaticos.json](./workflow-reportes-automaticos.json) y actívalo (**Active = ON**).

## 3. Disparar ambos pipelines en vivo (Webhook de prueba manual)

Con MS3 corriendo en `http://localhost:8003` (y `N8N_API_KEY=biblioteca-n8n-local-key`):

```powershell
# Pipeline 1: Evaluación de reglas de monitoreo y alertas
Invoke-RestMethod -Method Post -Uri "http://localhost:5678/webhook/monitoreo-ocupacion-prueba" | ConvertTo-Json -Depth 5

# Pipeline 2: Generación de reporte IA + descarga automática de Excel (.xlsx)
Invoke-RestMethod -Method Post -Uri "http://localhost:5678/webhook/reporte-automatico-prueba" `
  -ContentType "application/json" `
  -Body '{"tipoReporte":"diario"}' | ConvertTo-Json -Depth 5
```

> Si los workflows están en modo prueba (sin activar), usa `/webhook-test/monitoreo-ocupacion-prueba` y `/webhook-test/reporte-automatico-prueba` tras presionar **Listen for test event** en el editor de n8n.
