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
  type ProposedAction
} from '../../services/agente.service';
import { AuthService } from '../../services/auth.service';

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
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
  readonly quickPrompts = [
    '¿Cuál es la ocupación actual?',
    'Analiza patrones de asistencia y sugiéreme mejoras',
    'Lista usuarios registrados'
  ];

  messages: ChatMessage[] = [
    {
      role: 'assistant',
      text: 'Hola, soy el Agente Inteligente del SGE conectado mediante protocolo MCP a los microservicios de Gestión, Control de Accesos y Analítica. Puedes consultarme métricas reales o solicitar acciones administrativas con confirmación en 2 pasos.',
      timestamp: this.nowLabel()
    }
  ];

  mcpTools: McpToolInfo[] = [];
  showToolsCatalog = false;
  toolsError = '';
  promptText = '';
  sending = false;
  sessionId?: string;

  constructor(
    private readonly agenteService: AgenteService,
    private readonly authService: AuthService
  ) {}

  get canUseAgent(): boolean {
    return this.authService.canManageMiembros();
  }

  ngOnInit(): void {
    void this.cargarHerramientas();
  }

  async cargarHerramientas(): Promise<void> {
    this.toolsError = '';
    try {
      const response = await this.agenteService.listarHerramientas();
      this.mcpTools = response.tools;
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

    this.messages.push({
      role: 'user',
      text,
      timestamp: this.nowLabel()
    });
    this.promptText = '';
    this.sending = true;

    try {
      const response = await this.agenteService.enviarMensaje(text, this.sessionId);
      this.sessionId = response.sessionId;
      this.messages.push({
        role: 'assistant',
        text: response.reply,
        timestamp: this.nowLabel(),
        toolsUsed: response.toolsUsed,
        confirmationToken: response.requiresConfirmation ? response.confirmationToken : undefined,
        proposedAction: response.requiresConfirmation ? response.proposedAction : undefined,
        confirmationState: response.requiresConfirmation ? 'pending' : undefined
      });
    } catch (error) {
      this.messages.push({
        role: 'system',
        text: this.extractError(error, 'Error al comunicarse con el Agente Inteligente.'),
        timestamp: this.nowLabel()
      });
    } finally {
      this.sending = false;
    }
  }

  async resolverConfirmacion(msg: ChatMessage, approved: boolean): Promise<void> {
    if (!msg.confirmationToken || msg.confirmationState !== 'pending') return;

    msg.confirmationState = 'confirming';
    try {
      const outcome = await this.agenteService.confirmarAccion(msg.confirmationToken, approved);
      msg.confirmationState = approved && outcome.executed ? 'approved' : 'rejected';
      msg.confirmationResult = outcome.message;
      this.messages.push({
        role: 'assistant',
        text: outcome.message,
        timestamp: this.nowLabel(),
        toolsUsed: outcome.executed ? [outcome.tool] : []
      });
    } catch (error) {
      msg.confirmationState = 'pending';
      this.messages.push({
        role: 'system',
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
