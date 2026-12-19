import {
  AIMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type BaseMessage
} from '@langchain/core/messages';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { z } from 'zod';
import { config } from '../config.js';
import type { AuthenticatedActor } from '../security/keycloak.js';
import { ConfirmationStore, type PendingConfirmation } from './confirmation-store.js';
import type { McpSgeClient } from './mcp-client.js';

export const SENSITIVE_TOOLS = new Set<string>([
  'cambiar_habilitacion_usuario',
  'proponer_alerta_ocupacion'
]);

const SYSTEM_PROMPT = `Eres el Agente Inteligente del Sistema de Gestión Empresarial (SGE) de la Plataforma Inteligente de Gestión y Control de Acceso a Bibliotecas.

REGLAS ESTRICTAS DE OPERACIÓN:
1. NUNCA inventes cifras, nombres de usuarios, porcentajes de ocupación ni clusters. Usa SIEMPRE las herramientas MCP disponibles para consultar datos reales de los microservicios (MS1 biblio_back, MS2 control-accesos, MS3 analitica-reportes).
2. Si un microservicio no responde o devuelve error, indícalo con transparencia sin inventar datos de respaldo.
3. COMPORTAMIENTO PROACTIVO ("Debes sugerir"): Después de responder con los datos reales, analiza la situación y sugiere proactivamente 1 a 3 acciones administrativas concretas cuando corresponda:
   - Si detectas ocupación alta (>= 70%) o cercana a la capacidad, sugiere proponer una alerta de ocupación o reforzar el control de accesos.
   - Si detectas miembros deshabilitados o préstamos vencidos, sugiere revisar esos casos o actualizar habilitaciones.
   - Si analizas patrones K-Means de asistencia, sugiere ajustes de horarios, personal o capacidad según las franjas y días de mayor demanda.
4. ACCIONES SENSIBLES EN 2 PASOS: Cuando el administrador solicite habilitar/deshabilitar un miembro (cambiar_habilitacion_usuario) o configurar/crear una alerta de ocupación (proponer_alerta_ocupacion, que persiste la regla en MS3 POST /monitoreos), invoca la herramienta correspondiente; el sistema interceptará la ejecución y generará una propuesta pendiente de confirmación explícita. Explica claramente qué se va a hacer y pide al administrador que confirme o cancele desde el cuadro de confirmación.
5. REPORTES ADMINISTRATIVOS: Si el administrador solicita un reporte ejecutivo o resumen descargable en Excel/CSV, usa generar_reporte_administrativo para crearlo en MS3 y comparte los indicadores, el resumen y los enlaces de exportación (.xlsx / .csv).
6. Responde en español, de forma clara, concisa y estructurada para un perfil de Administrador.`;

export interface AgentChatResponse {
  sessionId: string;
  reply: string;
  toolsUsed: string[];
  requiresConfirmation: boolean;
  confirmationToken?: string;
  proposedAction?: {
    tool: string;
    summary: string;
    parameters: Record<string, unknown>;
    expiresAt: string;
  };
}

interface SessionMemory {
  messages: BaseMessage[];
  updatedAt: number;
}

function buildActionSummary(toolName: string, args: Record<string, unknown>): string {
  if (toolName === 'cambiar_habilitacion_usuario') {
    const accion = args.habilitado ? 'HABILITAR' : 'DESHABILITAR';
    const motivo = typeof args.motivo === 'string' && args.motivo.trim() ? ` (Motivo: ${args.motivo.trim()})` : '';
    return `${accion} al miembro con ID ${String(args.id)} en MS1 (biblio_back)${motivo}.`;
  }
  if (toolName === 'proponer_alerta_ocupacion') {
    const umbralTexto =
      typeof args.limiteOcupacion === 'number'
        ? `límite ${args.limiteOcupacion} visitas`
        : `umbral ${String(args.umbralOcupacionPorcentaje ?? 80)}%`;
    const nombre =
      typeof args.nombre === 'string' && args.nombre.trim()
        ? args.nombre.trim()
        : `Alerta de ocupación (${umbralTexto})`;
    return `Crear regla de monitoreo "${nombre}" (${umbralTexto}) vía ${String(args.canalNotificacion)} en MS3 (POST /monitoreos).`;
  }
  return `Ejecutar herramienta administrativa ${toolName} con parámetros ${JSON.stringify(args)}.`;
}

function zodSchemaForTool(toolName: string): z.AnyZodObject {
  switch (toolName) {
    case 'consultar_usuarios':
      return z.object({
        soloDeshabilitados: z
          .boolean()
          .optional()
          .describe('Si es true, devuelve solo los miembros deshabilitados.')
      });
    case 'consultar_usuario':
      return z.object({
        id: z.string().min(1).describe('ID del miembro o usuario en MS1.')
      });
    case 'consultar_ocupacion_y_estadisticas':
      return z.object({});
    case 'consultar_patrones_asistencia':
      return z.object({});
    case 'consultar_estado_accesos':
      return z.object({
        miembroId: z.string().optional().describe('ID opcional del miembro para revisar SAGA QR.'),
        sagaId: z.string().optional().describe('UUID opcional de la SAGA QR.')
      });
    case 'cambiar_habilitacion_usuario':
      return z.object({
        id: z.string().min(1).describe('ID del miembro en MS1.'),
        habilitado: z.boolean().describe('true para habilitar, false para deshabilitar.'),
        motivo: z.string().optional().describe('Motivo administrativo del cambio.')
      });
    case 'proponer_alerta_ocupacion':
      return z.object({
        nombre: z.string().optional().describe('Nombre de la regla de monitoreo.'),
        limiteOcupacion: z.number().int().min(0).optional().describe('Límite absoluto de visitas abiertas.'),
        umbralOcupacionPorcentaje: z
          .number()
          .min(1)
          .max(100)
          .optional()
          .describe('Porcentaje de ocupación (1-100) para disparar alerta.'),
        condicion: z.enum(['>=', '>', '<=', '<']).optional().describe('Operador de comparación.'),
        canalNotificacion: z
          .enum(['email', 'whatsapp', 'webhook_n8n'])
          .describe('Canal de notificación.'),
        destinatario: z.string().optional().describe('Destinatario de la alerta.'),
        frecuenciaMinutos: z.number().int().min(1).max(1440).optional().describe('Frecuencia en minutos.')
      });
    case 'generar_reporte_administrativo':
      return z.object({
        tipoReporte: z
          .enum(['diario', 'semanal', 'mensual', 'personalizado'])
          .optional()
          .describe('Tipo de reporte a generar en MS3.'),
        fechaInicio: z.string().optional().describe('Fecha inicio YYYY-MM-DD.'),
        fechaFin: z.string().optional().describe('Fecha fin YYYY-MM-DD.')
      });
    default:
      return z.object({});
  }
}

function extractTextContent(content: AIMessage['content']): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (typeof part === 'object' && part !== null && 'text' in part) {
          return String((part as { text?: unknown }).text ?? '');
        }
        return '';
      })
      .join('')
      .trim();
  }
  return String(content ?? '');
}

export class SgeAgentService {
  private readonly sessions = new Map<string, SessionMemory>();

  constructor(
    private readonly mcpClient: McpSgeClient,
    private readonly confirmations: ConfirmationStore
  ) {}

  async chat(input: {
    message: string;
    sessionId: string;
    actor: AuthenticatedActor;
  }): Promise<AgentChatResponse> {
    if (!config.geminiApiKey) {
      throw new Error(
        'GEMINI_API_KEY no está configurada en el entorno de agente-mcp. Configúrala en agente-mcp/.env para habilitar Gemini.'
      );
    }

    const mcpTools = await this.mcpClient.listTools();
    const toolsUsed: string[] = [];
    let pendingProposal: PendingConfirmation | null = null;

    const lcTools = mcpTools.map((tool) => {
      return new DynamicStructuredTool({
        name: tool.name,
        description: tool.description ?? `Herramienta MCP ${tool.name}`,
        schema: zodSchemaForTool(tool.name),
        func: async (args: Record<string, unknown>) => {
          if (!toolsUsed.includes(tool.name)) {
            toolsUsed.push(tool.name);
          }

          if (SENSITIVE_TOOLS.has(tool.name)) {
            const summary = buildActionSummary(tool.name, args);
            pendingProposal = this.confirmations.create({
              actorSub: input.actor.subject,
              actorUsername: input.actor.username,
              toolName: tool.name,
              toolArgs: args,
              summary
            });

            return JSON.stringify({
              status: 'PENDING_CONFIRMATION',
              confirmationToken: pendingProposal.confirmationToken,
              summary,
              instruccion:
                'NO se ejecutó aún. Informa al administrador el resumen exacto y pídele confirmar o cancelar usando el cuadro de confirmación.'
            });
          }

          const result = await this.mcpClient.callTool(tool.name, args, input.actor.accessToken);
          return result.text;
        }
      });
    });

    const llm = new ChatGoogleGenerativeAI({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      temperature: 0.2
    }).bindTools(lcTools);

    const history = this.getSessionHistory(input.sessionId);
    const workingMessages: BaseMessage[] = [
      new SystemMessage(SYSTEM_PROMPT),
      ...history,
      new HumanMessage(input.message)
    ];

    const toolMap = new Map(lcTools.map((t) => [t.name, t]));
    let finalText = '';

    for (let step = 0; step < 6; step++) {
      const aiMessage = await llm.invoke(workingMessages);
      workingMessages.push(aiMessage);

      const toolCalls = aiMessage.tool_calls ?? [];
      if (toolCalls.length === 0) {
        finalText = extractTextContent(aiMessage.content);
        break;
      }

      for (const call of toolCalls) {
        const selected = toolMap.get(call.name);
        let output: string;
        if (!selected) {
          output = JSON.stringify({ error: `Herramienta no disponible: ${call.name}` });
        } else {
          try {
            output = await selected.invoke((call.args ?? {}) as Record<string, unknown>);
          } catch (err) {
            output = JSON.stringify({
              error: err instanceof Error ? err.message : String(err)
            });
          }
        }

        workingMessages.push(
          new ToolMessage({
            tool_call_id: call.id ?? `${call.name}-${step}`,
            name: call.name,
            content: output
          })
        );
      }
    }

    if (!finalText) {
      finalText =
        'No pude completar una respuesta final en este turno. Por favor, reformula la consulta o inténtalo nuevamente.';
    }

    this.saveSessionTurn(input.sessionId, input.message, finalText);

    const proposal = pendingProposal as PendingConfirmation | null;
    if (proposal) {
      return {
        sessionId: input.sessionId,
        reply: finalText,
        toolsUsed,
        requiresConfirmation: true,
        confirmationToken: proposal.confirmationToken,
        proposedAction: {
          tool: proposal.toolName,
          summary: proposal.summary,
          parameters: proposal.toolArgs,
          expiresAt: new Date(proposal.expiresAt).toISOString()
        }
      };
    }

    return {
      sessionId: input.sessionId,
      reply: finalText,
      toolsUsed,
      requiresConfirmation: false
    };
  }

  async confirmAction(input: {
    confirmationToken: string;
    approved: boolean;
    actor: AuthenticatedActor;
  }) {
    const decision = this.confirmations.consume(
      input.confirmationToken,
      input.actor.subject,
      input.approved
    );

    if (!decision.ok) {
      return decision;
    }

    const { item } = decision;
    if (!input.approved) {
      return {
        ok: true as const,
        executed: false,
        tool: item.toolName,
        summary: item.summary,
        message: 'Acción cancelada por el administrador. No se realizó ningún cambio.'
      };
    }

    const result = await this.mcpClient.callTool(
      item.toolName,
      item.toolArgs,
      input.actor.accessToken
    );

    if (result.isError) {
      return {
        ok: false as const,
        statusCode: 502,
        error: `Error al ejecutar ${item.toolName} en el servidor MCP: ${result.text}`
      };
    }

    return {
      ok: true as const,
      executed: true,
      tool: item.toolName,
      summary: item.summary,
      result: result.parsed ?? result.text,
      message: `Acción ejecutada correctamente mediante el servidor MCP (${item.toolName}).`
    };
  }

  private getSessionHistory(sessionId: string): BaseMessage[] {
    const entry = this.sessions.get(sessionId);
    if (!entry) return [];
    return entry.messages.slice(-10);
  }

  private saveSessionTurn(sessionId: string, userMessage: string, assistantMessage: string) {
    const current = this.sessions.get(sessionId)?.messages ?? [];
    current.push(new HumanMessage(userMessage), new AIMessage(assistantMessage));
    this.sessions.set(sessionId, {
      messages: current.slice(-12),
      updatedAt: Date.now()
    });
  }
}
