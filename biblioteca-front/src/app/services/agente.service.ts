import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface McpToolInfo {
  name: string;
  description: string;
  requiresConfirmation: boolean;
}

export interface McpToolsListResponse {
  protocol: string;
  server: string;
  count: number;
  tools: McpToolInfo[];
}

export interface ProposedAction {
  tool: string;
  summary: string;
  parameters: Record<string, unknown>;
  expiresAt: string;
}

export interface AgentChatResponse {
  sessionId: string;
  reply: string;
  toolsUsed: string[];
  requiresConfirmation: boolean;
  confirmationToken?: string;
  proposedAction?: ProposedAction;
}

export interface AgentConfirmResponse {
  ok: boolean;
  executed: boolean;
  tool: string;
  summary: string;
  message: string;
  result?: unknown;
}

@Injectable({ providedIn: 'root' })
export class AgenteService {
  private readonly baseUrl: string;

  constructor(private readonly http: HttpClient) {
    const runtimeUrl =
      typeof window !== 'undefined'
        ? (window as { __BIBLIOTECA_AGENT_URL__?: string }).__BIBLIOTECA_AGENT_URL__
        : undefined;
    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const envUrl = 'agentApiUrl' in environment ? environment.agentApiUrl : undefined;
    const defaultUrl = isLocalHost ? (envUrl || 'http://localhost:3005') : '';
    this.baseUrl = (runtimeUrl ?? defaultUrl).replace(/\/+$/, '');
  }

  listarHerramientas(): Promise<McpToolsListResponse> {
    return firstValueFrom(
      this.http.get<McpToolsListResponse>(`${this.baseUrl}/api/agente/herramientas`)
    );
  }

  enviarMensaje(message: string, sessionId?: string): Promise<AgentChatResponse> {
    return firstValueFrom(
      this.http.post<AgentChatResponse>(`${this.baseUrl}/api/agente/chat`, {
        message,
        sessionId
      })
    );
  }

  confirmarAccion(confirmationToken: string, approved: boolean): Promise<AgentConfirmResponse> {
    return firstValueFrom(
      this.http.post<AgentConfirmResponse>(`${this.baseUrl}/api/agente/confirmar`, {
        confirmationToken,
        approved
      })
    );
  }
}
