import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import {
  AuthError,
  extractBearerToken,
  verifyKeycloakToken,
  type AuthenticatedActor
} from '../security/keycloak.js';
import { SENSITIVE_TOOLS, SgeAgentService } from './agent.js';
import { ConfirmationStore } from './confirmation-store.js';
import { McpSgeClient } from './mcp-client.js';

type AuthedRequest = Request & { actor?: AuthenticatedActor };

const app = express();
const mcpClient = new McpSgeClient();
const confirmations = new ConfirmationStore();
const agentService = new SgeAgentService(mcpClient, confirmations);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origen CORS no permitido: ${origin}`));
    },
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'OPTIONS']
  })
);
app.use(express.json({ limit: '1mb' }));

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req.headers.authorization);
    req.actor = await verifyKeycloakToken(token, 'ADMINISTRADOR');
    next();
  } catch (error) {
    if (error instanceof AuthError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }
    res.status(401).json({ error: 'No autorizado.' });
  }
}

const chatBodySchema = z.object({
  message: z.string().trim().min(1, 'El mensaje no puede estar vacío.').max(4000),
  sessionId: z.string().trim().min(1).max(120).optional()
});

const confirmBodySchema = z.object({
  confirmationToken: z.string().uuid('confirmationToken debe ser un UUID válido.'),
  approved: z.boolean()
});

app.get('/api/agente/health', async (_req, res) => {
  try {
    const tools = await mcpClient.listTools();
    res.json({
      status: 'ok',
      service: 'biblioteca-agente-mcp',
      model: config.geminiModel,
      geminiConfigured: Boolean(config.geminiApiKey),
      mcpConnected: true,
      mcpToolsCount: tools.length
    });
  } catch (error) {
    res.status(503).json({
      status: 'degraded',
      service: 'biblioteca-agente-mcp',
      mcpConnected: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
});

app.get('/api/agente/herramientas', async (_req, res) => {
  try {
    const tools = await mcpClient.listTools();
    res.json({
      protocol: 'MCP (Model Context Protocol)',
      server: 'biblioteca-sge-mcp-server',
      count: tools.length,
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? '',
        requiresConfirmation: SENSITIVE_TOOLS.has(tool.name),
        inputSchema: tool.inputSchema
      }))
    });
  } catch (error) {
    res.status(503).json({
      error: 'No se pudo consultar el servidor MCP.',
      detail: error instanceof Error ? error.message : String(error)
    });
  }
});

app.post('/api/agente/chat', requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Solicitud inválida.',
      details: parsed.error.issues.map((i) => i.message)
    });
    return;
  }

  try {
    const sessionId = parsed.data.sessionId ?? randomUUID();
    const response = await agentService.chat({
      message: parsed.data.message,
      sessionId,
      actor: req.actor!
    });
    res.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

app.post('/api/agente/confirmar', requireAdmin, async (req: AuthedRequest, res) => {
  const parsed = confirmBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Solicitud inválida.',
      details: parsed.error.issues.map((i) => i.message)
    });
    return;
  }

  try {
    const outcome = await agentService.confirmAction({
      confirmationToken: parsed.data.confirmationToken,
      approved: parsed.data.approved,
      actor: req.actor!
    });

    if (!outcome.ok) {
      res.status(outcome.statusCode).json({ error: outcome.error });
      return;
    }

    res.json(outcome);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

const server = app.listen(config.port, () => {
  console.log(
    `[agent-api] Agente Inteligente SGE escuchando en http://localhost:${config.port} (modelo: ${config.geminiModel})`
  );
});

async function shutdown() {
  console.log('[agent-api] Cerrando conexiones...');
  await mcpClient.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
