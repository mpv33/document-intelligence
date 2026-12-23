import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { DocumentIntelligenceClient, DocumentIntelligenceError, type ClientOptions } from 'document-intelligence-sdk';
import { serializeResult, visibleTools } from './tools';

export interface ServerConfig {
  apiUrl: string;
  apiKey?: string;
  /** Hides every tool that writes or runs something. Use for analysts who should only read. */
  readOnly: boolean;
  /** Passed through to the SDK, mainly for tests. */
  clientOptions?: Partial<ClientOptions>;
}

export const SERVER_NAME = 'document-intelligence';
export const SERVER_VERSION = '0.1.0';

/**
 * Builds the MCP server. The server is a thin layer over the SDK: each tool maps to one SDK call,
 * and the API key's scopes still apply. Read-only mode is an extra filter on top of those scopes.
 */
export function createMcpServer(config: ServerConfig): Server {
  const client = new DocumentIntelligenceClient({
    baseUrl: config.apiUrl,
    apiKey: config.apiKey,
    ...config.clientOptions,
  });
  const tools = visibleTools({ readOnly: config.readOnly });
  const byName = new Map(tools.map((tool) => [tool.name, tool]));

  const server = new Server(
    { name: SERVER_NAME, version: SERVER_VERSION },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = byName.get(request.params.name);
    if (!tool) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown or disabled tool "${request.params.name}".` }],
      };
    }
    try {
      const result = await tool.run(client, (request.params.arguments ?? {}) as Record<string, unknown>);
      return { content: [{ type: 'text', text: serializeResult(result) }] };
    } catch (error) {
      const message =
        error instanceof DocumentIntelligenceError
          ? `${error.code} (HTTP ${error.status}): ${error.message}`
          : error instanceof Error
            ? error.message
            : 'Unknown error';
      return { isError: true, content: [{ type: 'text', text: message }] };
    }
  });

  return server;
}
