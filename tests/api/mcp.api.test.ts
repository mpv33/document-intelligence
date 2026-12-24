import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type PlatformServices } from '../../apps/api/src/app';
import { FixedWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter';
import { ApiKeyService } from '../../apps/api/src/modules/developer/api-key.service';
import { InMemoryApiKeyRepository } from '../../apps/api/src/modules/developer/api-key.repository';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { InMemoryWebhookRepository } from '../../apps/api/src/modules/webhooks/webhook.repository';
import { WebhookService } from '../../apps/api/src/modules/webhooks/webhook.service';
import { InMemoryDocumentRepository } from './in-memory-repository';
import { InMemoryFileStorage } from './in-memory-file-storage';
import { InMemoryJobRepository } from './in-memory-job-repository';

process.env.LOG_LEVEL = 'silent';

describe('Hosted MCP endpoint', () => {
  let server: Server;
  let mcpUrl: URL;
  let keys: ApiKeyService;
  let documents: DocumentsService;
  let webhooks: WebhookService;
  let readWriteKey: string;
  let readOnlyKey: string;

  beforeAll(async () => {
    documents = new DocumentsService(new InMemoryDocumentRepository(), new InMemoryFileStorage(), new InMemoryJobRepository(), {
      retryBaseMs: 0,
    });
    keys = new ApiKeyService(new InMemoryApiKeyRepository());
    webhooks = new WebhookService(new InMemoryWebhookRepository(), {
      maxAttempts: 1,
      retryBaseMs: 0,
      timeoutMs: 1000,
      allowPrivateNetworks: false,
    });
    const platform: PlatformServices = {
      keys,
      webhooks,
      limiter: new FixedWindowRateLimiter(10_000),
      authEnabled: true,
      adminToken: 'test-admin-token',
    };
    readWriteKey = (await keys.create({ name: 'mcp rw', scopes: ['read', 'write'] })).key;
    readOnlyKey = (await keys.create({ name: 'mcp ro', scopes: ['read'] })).key;

    const app = createApp(documents, undefined, undefined, undefined, platform);
    server = await new Promise<Server>((resolve) => {
      const listening = createServer(app).listen(0, '127.0.0.1', () => resolve(listening));
    });
    mcpUrl = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/mcp`);
  });

  afterAll(async () => {
    await webhooks.drain();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    await documents.close();
  });

  async function connect(apiKey: string | undefined, readOnly = false) {
    const url = new URL(mcpUrl);
    if (readOnly) url.searchParams.set('readOnly', 'true');
    const headers: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    const transport = new StreamableHTTPClientTransport(url, { requestInit: { headers } });
    const client = new Client({ name: 'mcp-test', version: '0.0.0' });
    await client.connect(transport);
    return client;
  }

  function text(result: unknown): string {
    const content = (result as { content: Array<{ type: string; text: string }> }).content;
    return content.map((c) => c.text).join('\n');
  }

  it('rejects requests without an API key', async () => {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('API_KEY_REQUIRED');
  });

  it('lists every tool for a read-write key', async () => {
    const client = await connect(readWriteKey);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names.sort()).toEqual([
      'extract_fields',
      'get_audit',
      'get_document',
      'get_document_result',
      'list_documents',
      'run_audit',
      'upload_document',
    ]);
    await client.close();
  });

  it('hides write tools when readOnly=true', async () => {
    const client = await connect(readWriteKey, true);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toContain('list_documents');
    expect(names).not.toContain('upload_document');
    await client.close();
  });

  it('runs read tools as the caller', async () => {
    const client = await connect(readWriteKey);
    const missing = await client.callTool({ name: 'get_audit', arguments: { runId: 'aud_missing' } });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toContain('NOT_FOUND');
    const list = await client.callTool({ name: 'list_documents', arguments: { limit: 5 } });
    expect(list.isError).not.toBe(true);
    await client.close();
  });

  it('derives read-only mode from the key scopes, not the URL', async () => {
    const client = await connect(readOnlyKey);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    expect(names).toContain('list_documents');
    expect(names).not.toContain('upload_document');

    const result = await client.callTool({
      name: 'upload_document',
      arguments: { filename: 'a.pdf', contentBase64: Buffer.from('x').toString('base64') },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('disabled');
    await client.close();
  });

  it('ignores readOnly=false for a read-only key', async () => {
    const url = new URL(mcpUrl);
    url.searchParams.set('readOnly', 'false');
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${readOnlyKey}` } },
    });
    const client = new Client({ name: 'mcp-test', version: '0.0.0' });
    await client.connect(transport);
    const { tools } = await client.listTools();
    expect(tools.some((t) => t.name === 'upload_document')).toBe(false);
    await client.close();
  });
});
