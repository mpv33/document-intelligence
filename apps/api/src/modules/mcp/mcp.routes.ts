import type { Request, RequestHandler } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpServer } from 'mcp-server/dist/server';
import { HttpError } from '../../core/http-error';

/** Raw API key the caller presented, mirroring the auth gate (`X-API-Key` first, then `Bearer dik_…`). */
function presentedApiKey(req: Request): string | undefined {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.startsWith('dik_')) return token;
  }
  return undefined;
}

/**
 * URL of this API as seen by the caller. The MCP tools call the REST API over HTTP with the caller's
 * own key, so every tool call goes through the same auth, scope, and metering checks as a direct call.
 */
function selfApiUrl(req: Request, apiPrefix: string): string {
  const proto = (req.get('x-forwarded-proto') ?? req.protocol).split(',')[0]!.trim();
  return `${proto}://${req.get('host')}${apiPrefix}`;
}

/**
 * Hosted MCP endpoint (Streamable HTTP, stateless). Mount with `app.all('/api/v1/mcp', createMcpHandler('/api/v1'))`
 * after the platform auth gate. Clients connect with a URL and an API key:
 *   { "url": "https://<api-host>/api/v1/mcp", "headers": { "Authorization": "Bearer dik_live_…" } }
 * Read-only mode is decided by the key's scopes: a key without `write` (or `admin`) never sees write tools.
 * `?readOnly=true` can only narrow a read-write key further; it can never grant anything.
 */
export function createMcpHandler(apiPrefix: string): RequestHandler {
  return async (req, res) => {
    const apiKey = presentedApiKey(req);
    const principal = req.principal;
    if (!apiKey || principal?.kind !== 'api_key') {
      throw new HttpError(401, 'API_KEY_REQUIRED', 'MCP needs an API key: send Authorization: Bearer dik_… or X-API-Key.');
    }
    const keyCanWrite = principal.scopes.includes('write') || principal.scopes.includes('admin');

    const server = createMcpServer({
      apiUrl: selfApiUrl(req, apiPrefix),
      apiKey,
      readOnly: !keyCanWrite || req.query.readOnly === 'true',
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  };
}
