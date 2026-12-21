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
      name: 'Asistente de Ocupación y Analítica',
      role: 'Supervisa aforo en tiempo real, patrones de asistencia, alertas de ocupación y reportes ejecutivos.',
      description: 'Ideal para seguimiento operativo de salas, horarios pico y generación de reportes descargables.',
      model: 'Asistente IA',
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
      name: 'Asistente de Usuarios y Gestión',
      role: 'Apoya en la gestión de usuarios, habilitaciones de acceso y seguimiento administrativo.',
      description: 'Permite consultar usuarios registrados, revisar estados de habilitación y proponer cambios seguros.',
      model: 'Asistente IA',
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
      'Genera un reporte ejecutivo diario'
    ],
    agente_bibliotecario: [
      'Lista los usuarios registrados y su estado de habilitación',
      '¿Qué usuarios están actualmente deshabilitados?',
      'Sugiéreme acciones administrativas prioritarias'
    ]
  };

  readonly threads: Record<SgeAgentId, ChatMessage[]> = {
    agente_operativo: [
      {
        role: 'assistant',
        senderLabel: 'Asistente de Ocupación y Analítica',
        text: 'Hola. Puedo consultar la ocupación actual, analizar horarios pico y patrones de asistencia, configurar alertas de aforo y generar reportes ejecutivos descargables.',
        timestamp: this.nowLabel()
      }
    ],
    agente_bibliotecario: [
      {
        role: 'assistant',
        senderLabel: 'Asistente de Usuarios y Gestión',
        text: 'Hola. Puedo consultar usuarios registrados, revisar estados de habilitación y preparar acciones administrativas con confirmación previa antes de aplicarlas.',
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
    } catch (error) {
      this.toolsError = this.extractError(
        error,
        'El servicio del asistente no está disponible en este momento.'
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
