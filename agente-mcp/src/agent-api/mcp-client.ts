import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface McpToolCallResult {
  isError: boolean;
  text: string;
  parsed?: unknown;
}

export class McpSgeClient {
  private client: Client | null = null;
  private transport: StdioClientTransport | null = null;
  private connecting: Promise<Client> | null = null;

  private resolveServerCommand(): { command: string; args: string[] } {
    const isTsSource = __filename.endsWith('.ts');
    if (isTsSource) {
      const serverTs = path.resolve(__dirname, '../mcp-server/server.ts');
      const tsxBin = path.resolve(
        __dirname,
        '../../node_modules/.bin',
        process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
      );
      return { command: tsxBin, args: [serverTs] };
    }
    const serverJs = path.resolve(__dirname, '../mcp-server/server.js');
    return { command: process.execPath, args: [serverJs] };
  }

  private async ensureConnected(): Promise<Client> {
    if (this.client) return this.client;
    if (this.connecting) return this.connecting;

    this.connecting = (async () => {
      const { command, args } = this.resolveServerCommand();
      const env: Record<string, string> = {};
      for (const [k, v] of Object.entries(process.env)) {
        if (typeof v === 'string') env[k] = v;
      }

      const transport = new StdioClientTransport({
        command,
        args,
        env,
        stderr: 'inherit'
      });

      const client = new Client(
        {
          name: 'biblioteca-sge-agent-api',
          version: '1.0.0'
        },
        {
          capabilities: {}
        }
      );

      transport.onclose = () => {
        this.client = null;
        this.transport = null;
      };

      await client.connect(transport);
      this.transport = transport;
      this.client = client;
      return client;
    })().finally(() => {
      this.connecting = null;
    });

    return this.connecting;
  }

  async listTools(): Promise<Tool[]> {
    const client = await this.ensureConnected();
    const response = await client.listTools();
    return response.tools;
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    authToken: string
  ): Promise<McpToolCallResult> {
    const client = await this.ensureConnected();
    const result = await client.callTool({
      name,
      arguments: args,
      _meta: {
        authToken
      }
    });

    const content = Array.isArray(result.content) ? result.content : [];
    const text = content
      .map((item) => {
        if (typeof item === 'object' && item !== null && 'type' in item && item.type === 'text') {
          return String((item as { text?: unknown }).text ?? '');
        }
        return JSON.stringify(item);
      })
      .join('\n');

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }

    return {
      isError: Boolean(result.isError),
      text,
      parsed
    };
  }

  async close(): Promise<void> {
    if (this.transport) {
      await this.transport.close();
      this.transport = null;
      this.client = null;
    }
  }
}
