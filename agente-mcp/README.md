# Agente Inteligente SGE + Servidor MCP (`agente-mcp`)

Implementación real del **Servidor MCP** (`@modelcontextprotocol/sdk`) y del **Agente Inteligente del SGE** (`LangChain.js` + `@langchain/google-genai` con Gemini API), comunicándose exclusivamente por HTTP/GraphQL con MS1 (`biblio_back`), MS2 (`control-accesos`) y MS3 (`analitica-reportes`).

## Ejecución local (sin Docker)

```powershell
cd agente-mcp
Copy-Item .env.example .env
# Edita .env y coloca tu GEMINI_API_KEY
npm install
npm run build
npm start
```

## Ejecución con Docker Compose (integrado con los stacks existentes)

```powershell
docker compose --env-file .env.control-accesos -f docker-compose.agente.yml up -d --build
```

## Pruebas rápidas (`curl` / script)

1. **Listar herramientas MCP registradas**:
   ```powershell
   curl.exe http://localhost:3005/api/agente/herramientas
   ```

2. **Consultar ocupación / patrones con sugerencia proactiva** (reemplaza `<TOKEN_ADMIN>` con un JWT de `ADMINISTRADOR` de Keycloak):
   ```powershell
   curl.exe -X POST http://localhost:3005/api/agente/chat `
     -H "Content-Type: application/json" `
     -H "Authorization: Bearer <TOKEN_ADMIN>" `
     -d "{\"message\":\"¿Cuál es la ocupación actual y qué mejoras sugieres?\"}"
   ```

3. **Acción sensible en 2 pasos**:
   ```powershell
   # Paso 1: Solicitar acción (devuelve requiresConfirmation: true y confirmationToken)
   curl.exe -X POST http://localhost:3005/api/agente/chat `
     -H "Content-Type: application/json" `
     -H "Authorization: Bearer <TOKEN_ADMIN>" `
     -d "{\"message\":\"Deshabilita al miembro 1 por mantenimiento\"}"

   # Paso 2: Confirmar explícitamente con el confirmationToken devuelto
   curl.exe -X POST http://localhost:3005/api/agente/confirmar `
     -H "Content-Type: application/json" `
     -H "Authorization: Bearer <TOKEN_ADMIN>" `
     -d "{\"confirmationToken\":\"<UUID_TOKEN>\",\"approved\":true}"
   ```

4. **Script automatizado**:
   ```powershell
   npm run test:smoke
   ```
