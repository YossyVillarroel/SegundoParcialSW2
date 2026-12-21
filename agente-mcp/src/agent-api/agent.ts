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

export type SgeAgentId = 'agente_operativo' | 'agente_bibliotecario';

export interface SgeAgentDefinition {
  id: SgeAgentId;
  name: string;
  role: string;
  description: string;
  allowedTools: string[];
  systemPrompt: string;
}

export const SENSITIVE_TOOLS = new Set<string>([
  'cambiar_habilitacion_usuario',
  'proponer_alerta_ocupacion',
  'registrar_devolucion_o_multa'
]);

export const SGE_AGENTS: Record<SgeAgentId, SgeAgentDefinition> = {
  agente_operativo: {
    id: 'agente_operativo',
    name: 'Agente 1 · Supervisor de Ocupación y Analítica',
    role: 'Monitoreo de aforo en tiempo real, estado de accesos/SAGA QR, clustering K-Means, alertas n8n y reportes ejecutivos IA.',
    description:
      'Especializado en control operativo de salas (MS2 + MS3): analiza ocupación en vivo, patrones no supervisados K-Means, propone reglas de monitoreo y genera reportes descargables en Excel.',
    allowedTools: [
      'consultar_ocupacion_y_estadisticas',
      'consultar_patrones_asistencia',
      'consultar_estado_accesos',
      'proponer_alerta_ocupacion',
      'generar_reporte_administrativo'
    ],
    systemPrompt: `Eres el AGENTE 1 (Supervisor de Ocupación, Accesos y Analítica) del Sistema de Gestión Empresarial (SGE) de la Biblioteca.

REGLAS ESTRICTAS:
1. NUNCA inventes cifras, porcentajes de ocupación ni clusters. Consulta SIEMPRE tus herramientas MCP reales conectadas a MS2 (control-accesos) y MS3 (analitica-reportes).
2. Si un microservicio no está disponible, infórmalo con transparencia sin inventar datos.
3. COMPORTAMIENTO PROACTIVO: Después de presentar los datos reales, sugiere 1 a 3 acciones operativas concretas (ej. crear una regla de alerta de ocupación para n8n si el aforo es alto, ajustar turnos según los clusters K-Means o generar un reporte ejecutivo en Excel).
4. ACCIONES EN 2 PASOS: Cuando soliciten configurar una alerta de ocupación (proponer_alerta_ocupacion), invoca la herramienta para generar la propuesta pendiente de confirmación explícita.
5. Responde en español de forma clara y ejecutiva.`
  },
  agente_bibliotecario: {
    id: 'agente_bibliotecario',
    name: 'Agente 2 · Gestión Bibliotecaria, Préstamos y Morosidad',
    role: 'Auditoría de catálogo de libros, control de préstamos activos/vencidos, aplicación de multas y habilitación de miembros.',
    description:
      'Especializado en gestión académica y morosidad (MS1 GraphQL): audita disponibilidad de ejemplares, detecta préstamos vencidos, gestiona devoluciones/multas y controla la habilitación de miembros.',
    allowedTools: [
      'consultar_catalogo_libros',
      'consultar_prestamos_y_morosidad',
      'consultar_usuarios',
      'consultar_usuario',
      'registrar_devolucion_o_multa',
      'cambiar_habilitacion_usuario'
    ],
    systemPrompt: `Eres el AGENTE 2 (Agente de Gestión Bibliotecaria, Préstamos y Morosidad) del Sistema de Gestión Empresarial (SGE) de la Biblioteca.

REGLAS ESTRICTAS:
1. NUNCA inventes libros, miembros, préstamos ni multas. Usa SIEMPRE tus herramientas MCP reales conectadas a MS1 (biblio_back GraphQL).
2. Si MS1 devuelve error o no está disponible, indícalo con honestidad.
3. COMPORTAMIENTO PROACTIVO: Al revisar préstamos, libros o miembros, sugiere proactivamente acciones concretas (ej. aplicar multa o registrar devolución en préstamos vencidos, o deshabilitar temporalmente a miembros con morosidad reiterada).
4. ACCIONES SENSIBLES EN 2 PASOS: Para cambiar habilitación de un miembro (cambiar_habilitacion_usuario) o registrar devolución/multa (registrar_devolucion_o_multa), invoca la herramienta correspondiente; el sistema creará una propuesta con token de confirmación en 2 pasos. Explica el resumen y solicita confirmación.
5. Responde en español de forma estructurada y precisa.`
  }
};

const MOBILE_OPERATOR_TOOLS = new Set<string>([
  'consultar_ocupacion_y_estadisticas',
  'consultar_estado_accesos',
  'consultar_catalogo_libros',
  'consultar_prestamos_y_morosidad'
]);

const MOBILE_SYSTEM_PROMPT = `Eres el Asistente IA Móvil para el Operador de Puerta de la Biblioteca.
Usa tus herramientas MCP de solo lectura para consultar en tiempo real ocupación en sala, estado de accesos, catálogo de libros disponibles y préstamos activos/vencidos.
Nunca inventes números. Responde de forma breve y directa (máximo 6 líneas) ideal para pantalla móvil.`;

export interface AgentChatResponse {
  agentId: SgeAgentId;
  agentName: string;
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
    const motivo =
      typeof args.motivo === 'string' && args.motivo.trim() ? ` (Motivo: ${args.motivo.trim()})` : '';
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
  if (toolName === 'registrar_devolucion_o_multa') {
    if (args.accion === 'devolver') {
      return `Registrar DEVOLUCIÓN del préstamo ID ${String(args.prestamoId)} en MS1 (marcarComoDevuelto).`;
    }
    return `Aplicar MULTA de Bs ${String(args.montoMulta ?? 10)} al préstamo ID ${String(args.prestamoId)} en MS1 (aplicarMulta).`;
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
    case 'consultar_patrones_asistencia':
    case 'consultar_prestamos_y_morosidad':
      return z.object({});
    case 'consultar_estado_accesos':
      return z.object({
        miembroId: z.string().optional().describe('ID opcional del miembro para revisar SAGA QR.'),
        sagaId: z.string().optional().describe('UUID opcional de la SAGA QR.')
      });
    case 'consultar_catalogo_libros':
      return z.object({
        categoria: z.string().optional().describe('Categoría opcional para filtrar libros.'),
        soloDisponibles: z.boolean().optional().describe('true para listar solo ejemplares disponibles.')
      });
    case 'cambiar_habilitacion_usuario':
      return z.object({
        id: z.string().min(1).describe('ID del miembro en MS1.'),
        habilitado: z.boolean().describe('true para habilitar, false para deshabilitar.'),
        motivo: z.string().optional().describe('Motivo administrativo del cambio.')
      });
    case 'registrar_devolucion_o_multa':
      return z.object({
        prestamoId: z.string().min(1).describe('ID del préstamo en MS1.'),
        accion: z.enum(['devolver', 'multar']).describe('devolver o multar.'),
        montoMulta: z.number().min(0).optional().describe('Monto de la multa si accion es multar.')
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

  listAgents() {
    return Object.values(SGE_AGENTS).map((a) => ({
      id: a.id,
      name: a.name,
      role: a.role,
      description: a.description,
      model: config.geminiModel,
      tools: a.allowedTools
    }));
  }

  async chat(input: {
    agentId?: SgeAgentId;
    message: string;
    sessionId: string;
    actor: AuthenticatedActor;
  }): Promise<AgentChatResponse> {
    if (!config.geminiApiKey) {
      throw new Error(
        'GEMINI_API_KEY no está configurada en el entorno de agente-mcp. Configúrala en .env para habilitar Gemini.'
      );
    }

    const agentDef = SGE_AGENTS[input.agentId ?? 'agente_operativo'] ?? SGE_AGENTS.agente_operativo;
    const allMcpTools = await this.mcpClient.listTools();
    const scopedTools = allMcpTools.filter((t) => agentDef.allowedTools.includes(t.name));
    const toolsUsed: string[] = [];
    let pendingProposal: PendingConfirmation | null = null;

    const lcTools = scopedTools.map((tool) => {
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

    const memoryKey = `${agentDef.id}:${input.sessionId}`;
    const history = this.getSessionHistory(memoryKey);
    const workingMessages: BaseMessage[] = [
      new SystemMessage(agentDef.systemPrompt),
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

    this.saveSessionTurn(memoryKey, input.message, finalText);

    const proposal = pendingProposal as PendingConfirmation | null;
    if (proposal) {
      return {
        agentId: agentDef.id,
        agentName: agentDef.name,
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
      agentId: agentDef.id,
      agentName: agentDef.name,
      sessionId: input.sessionId,
      reply: finalText,
      toolsUsed,
      requiresConfirmation: false
    };
  }

  async mobileChat(input: { message: string; actor: AuthenticatedActor }) {
    if (!config.geminiApiKey) {
      throw new Error('GEMINI_API_KEY no configurada en agente-mcp.');
    }

    const allMcpTools = await this.mcpClient.listTools();
    const scopedTools = allMcpTools.filter((t) => MOBILE_OPERATOR_TOOLS.has(t.name));
    const toolsUsed: string[] = [];

    const lcTools = scopedTools.map(
      (tool) =>
        new DynamicStructuredTool({
          name: tool.name,
          description: tool.description ?? tool.name,
          schema: zodSchemaForTool(tool.name),
          func: async (args: Record<string, unknown>) => {
            if (!toolsUsed.includes(tool.name)) toolsUsed.push(tool.name);
            const result = await this.mcpClient.callTool(tool.name, args, input.actor.accessToken);
            return result.text;
          }
        })
    );

    const llm = new ChatGoogleGenerativeAI({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      temperature: 0.2
    }).bindTools(lcTools);

    const messages: BaseMessage[] = [
      new SystemMessage(MOBILE_SYSTEM_PROMPT),
      new HumanMessage(input.message)
    ];

    const toolMap = new Map(lcTools.map((t) => [t.name, t]));
    let reply = '';
    for (let step = 0; step < 4; step++) {
      const ai = await llm.invoke(messages);
      messages.push(ai);
      const calls = ai.tool_calls ?? [];
      if (calls.length === 0) {
        reply = extractTextContent(ai.content);
        break;
      }
      for (const c of calls) {
        const selected = toolMap.get(c.name);
        const out = selected
          ? await selected.invoke((c.args ?? {}) as Record<string, unknown>)
          : JSON.stringify({ error: 'No disponible' });
        messages.push(
          new ToolMessage({
            tool_call_id: c.id ?? `${c.name}-${step}`,
            name: c.name,
            content: out
          })
        );
      }
    }

    return {
      reply: reply || 'Sin respuesta disponible.',
      toolsUsed
    };
  }

  async analyzeStudentIdCard(imageBase64: string, mimeType = 'image/jpeg') {
    if (!config.geminiApiKey) {
      throw new Error('GEMINI_API_KEY no configurada para análisis de visión IA.');
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.geminiModel
    )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

    const prompt =
      'Analiza esta imagen de carnet universitario o documento de identidad y extrae en JSON estricto ' +
      'los campos: {"nombreCompleto": "...", "registroUniversitario": "...", "numeroDocumento": "...", "observacion": "..."}. ' +
      'Si algún dato no es legible, coloca null en ese campo. Devuelve únicamente JSON válido.';

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: imageBase64.replace(/^data:[^;]+;base64,/, '')
                }
              }
            ]
          }
        ],
        generationConfig: { temperature: 0.1 }
      })
    });

    if (!res.ok) {
      throw new Error(`Gemini Vision devolvió HTTP ${res.status}`);
    }
    const body = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const match = /\{[\s\S]*\}/.exec(rawText);
    if (!match) {
      return { raw: rawText };
    }
    try {
      return JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return { raw: rawText };
    }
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

  private getSessionHistory(sessionKey: string): BaseMessage[] {
    const entry = this.sessions.get(sessionKey);
    if (!entry) return [];
    return entry.messages.slice(-10);
  }

  private saveSessionTurn(sessionKey: string, userMessage: string, assistantMessage: string) {
    const current = this.sessions.get(sessionKey)?.messages ?? [];
    current.push(new HumanMessage(userMessage), new AIMessage(assistantMessage));
    this.sessions.set(sessionKey, {
      messages: current.slice(-12),
      updatedAt: Date.now()
    });
  }
}
