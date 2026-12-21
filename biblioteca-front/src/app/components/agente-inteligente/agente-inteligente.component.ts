import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  AgenteService,
  type McpToolInfo,
  type ProposedAction,
  type SgeAgentId,
  type SgeAgentSummary
} from '../../services/agente.service';
import { AuthService } from '../../services/auth.service';

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  senderLabel?: string;
  text: string;
  timestamp: string;
  toolsUsed?: string[];
  confirmationToken?: string;
  proposedAction?: ProposedAction;
  confirmationState?: 'pending' | 'confirming' | 'approved' | 'rejected';
  confirmationResult?: string;
}

@Component({
  selector: 'app-agente-inteligente',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule
  ],
  templateUrl: './agente-inteligente.component.html',
  styleUrl: './agente-inteligente.component.css'
})
export class AgenteInteligenteComponent implements OnInit {
  selectedAgentId: SgeAgentId = 'agente_operativo';

  agents: SgeAgentSummary[] = [
    {
      id: 'agente_operativo',
      name: 'Agente 1 · Supervisor de Ocupación y Analítica',
      role: 'Monitoreo de aforo en vivo, SAGA QR, K-Means, alertas n8n y reportes Excel.',
      description: 'Conectado por MCP a MS2 (Control de Accesos) y MS3 (Analítica y Reportes).',
      model: 'gemini-2.5-flash',
      tools: [
        'consultar_ocupacion_y_estadisticas',
        'consultar_patrones_asistencia',
        'consultar_estado_accesos',
        'proponer_alerta_ocupacion',
        'generar_reporte_administrativo'
      ]
    },
    {
      id: 'agente_bibliotecario',
      name: 'Agente 2 · Gestión Bibliotecaria y Morosidad',
      role: 'Auditoría de catálogo, préstamos vencidos, multas y habilitación de miembros.',
      description: 'Conectado por MCP a MS1 (Gestión Empresarial GraphQL).',
      model: 'gemini-2.5-flash',
      tools: [
        'consultar_catalogo_libros',
        'consultar_prestamos_y_morosidad',
        'consultar_usuarios',
        'consultar_usuario',
        'registrar_devolucion_o_multa',
        'cambiar_habilitacion_usuario'
      ]
    }
  ];

  private readonly promptsByAgent: Record<SgeAgentId, string[]> = {
    agente_operativo: [
      '¿Cuál es la ocupación actual?',
      'Analiza patrones de asistencia y sugiéreme mejoras',
      'Genera un reporte administrativo diario con IA'
    ],
    agente_bibliotecario: [
      '¿Qué préstamos están vencidos o tienen multa? Sugiéreme acciones',
      'Consulta el catálogo de libros disponibles',
      'Lista usuarios registrados y miembros deshabilitados'
    ]
  };

  readonly threads: Record<SgeAgentId, ChatMessage[]> = {
    agente_operativo: [
      {
        role: 'assistant',
        senderLabel: 'Agente 1 · Supervisor Operativo',
        text: 'Soy el Agente 1 (Supervisor de Ocupación, Accesos y Analítica). Monitoreo MS2 y MS3 mediante protocolo MCP para analizar aforo, clusters K-Means, alertas para n8n y reportes en Excel.',
        timestamp: this.nowLabel()
      }
    ],
    agente_bibliotecario: [
      {
        role: 'assistant',
        senderLabel: 'Agente 2 · Gestión Bibliotecaria',
        text: 'Soy el Agente 2 (Gestión Bibliotecaria, Préstamos y Morosidad). Audito el catálogo de libros, préstamos vencidos, multas y habilitación de miembros en MS1 mediante protocolo MCP con confirmación en 2 pasos.',
        timestamp: this.nowLabel()
      }
    ]
  };

  private readonly sessionIds: Partial<Record<SgeAgentId, string>> = {};

  mcpTools: McpToolInfo[] = [];
  showToolsCatalog = false;
  toolsError = '';
  promptText = '';
  sending = false;

  constructor(
    private readonly agenteService: AgenteService,
    private readonly authService: AuthService
  ) {}

  get canUseAgent(): boolean {
    return this.authService.canManageMiembros();
  }

  get currentAgent(): SgeAgentSummary {
    return this.agents.find((a) => a.id === this.selectedAgentId) ?? this.agents[0];
  }

  get quickPrompts(): string[] {
    return this.promptsByAgent[this.selectedAgentId];
  }

  get messages(): ChatMessage[] {
    return this.threads[this.selectedAgentId];
  }

  ngOnInit(): void {
    void this.cargarHerramientas();
  }

  seleccionarAgente(id: SgeAgentId): void {
    if (this.sending) return;
    this.selectedAgentId = id;
  }

  async cargarHerramientas(): Promise<void> {
    this.toolsError = '';
    try {
      const response = await this.agenteService.listarHerramientas();
      this.mcpTools = response.tools;
      if (Array.isArray(response.agents) && response.agents.length >= 2) {
        this.agents = response.agents;
      }
    } catch (error) {
      this.toolsError = this.extractError(
        error,
        'No se pudo conectar con el servicio Agente MCP (verifica que agente-mcp esté levantado).'
      );
    }
  }

  usarEjemplo(prompt: string): void {
    this.promptText = prompt;
    void this.enviar();
  }

  async enviar(): Promise<void> {
    const text = this.promptText.trim();
    if (!text || this.sending || !this.canUseAgent) return;

    const agentId = this.selectedAgentId;
    const agentLabel = this.currentAgent.name;

    this.threads[agentId].push({
      role: 'user',
      senderLabel: 'Administrador',
      text,
      timestamp: this.nowLabel()
    });
    this.promptText = '';
    this.sending = true;

    try {
      const response = await this.agenteService.enviarMensaje(
        text,
        agentId,
        this.sessionIds[agentId]
      );
      this.sessionIds[agentId] = response.sessionId;
      this.threads[agentId].push({
        role: 'assistant',
        senderLabel: response.agentName || agentLabel,
        text: response.reply,
        timestamp: this.nowLabel(),
        toolsUsed: response.toolsUsed,
        confirmationToken: response.requiresConfirmation ? response.confirmationToken : undefined,
        proposedAction: response.requiresConfirmation ? response.proposedAction : undefined,
        confirmationState: response.requiresConfirmation ? 'pending' : undefined
      });
    } catch (error) {
      this.threads[agentId].push({
        role: 'system',
        senderLabel: 'Sistema',
        text: this.extractError(error, 'Error al comunicarse con el Agente Inteligente.'),
        timestamp: this.nowLabel()
      });
    } finally {
      this.sending = false;
    }
  }

  async resolverConfirmacion(msg: ChatMessage, approved: boolean): Promise<void> {
    if (!msg.confirmationToken || msg.confirmationState !== 'pending') return;

    const agentId = this.selectedAgentId;
    msg.confirmationState = 'confirming';
    try {
      const outcome = await this.agenteService.confirmarAccion(msg.confirmationToken, approved);
      msg.confirmationState = approved && outcome.executed ? 'approved' : 'rejected';
      msg.confirmationResult = outcome.message;
      this.threads[agentId].push({
        role: 'assistant',
        senderLabel: this.currentAgent.name,
        text: outcome.message,
        timestamp: this.nowLabel(),
        toolsUsed: outcome.executed ? [outcome.tool] : []
      });
    } catch (error) {
      msg.confirmationState = 'pending';
      this.threads[agentId].push({
        role: 'system',
        senderLabel: 'Sistema',
        text: this.extractError(error, 'No se pudo procesar la confirmación.'),
        timestamp: this.nowLabel()
      });
    }
  }

  private nowLabel(): string {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  private extractError(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const body = error.error as { error?: string; message?: string } | null;
      return body?.error || body?.message || fallback;
    }
    return error instanceof Error ? error.message : fallback;
  }
}
