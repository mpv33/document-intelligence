import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app';
import { ApiKeyService } from '../../apps/api/src/modules/developer/api-key.service';
import { InMemoryApiKeyRepository } from '../../apps/api/src/modules/developer/api-key.repository';
import { FixedWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { InMemoryWebhookRepository } from '../../apps/api/src/modules/webhooks/webhook.repository';
import { WebhookService } from '../../apps/api/src/modules/webhooks/webhook.service';
import { DocumentIntelligenceClient } from '../../packages/sdk/src/index';
import { createMcpServer } from '../../apps/mcp-server/src/server';
import { TOOLS, visibleTools } from '../../apps/mcp-server/src/tools';
import { InMemoryDocumentRepository } from '../api/in-memory-repository';
import { InMemoryFileStorage } from '../api/in-memory-file-storage';
import { InMemoryJobRepository } from '../api/in-memory-job-repository';

process.env.LOG_LEVEL = 'silent';

const ADMIN = 'mcp-admin-token';

describe('MCP server', () => {
  let api: Server;
  let documents: DocumentsService;
  let webhooks: WebhookService;
  let baseUrl: string;
  let readKey: string;
  let writeKey: string;

  beforeAll(async () => {
    documents = new DocumentsService(new InMemoryDocumentRepository(), new InMemoryFileStorage(), new InMemoryJobRepository(), { retryBaseMs: 0 });
    webhooks = new WebhookService(new InMemoryWebhookRepository(), { maxAttempts: 1, retryBaseMs: 1, timeoutMs: 1000, allowPrivateNetworks: true });
    const keys = new ApiKeyService(new InMemoryApiKeyRepository());
    const app = createApp(documents, undefined, undefined, undefined, {
      keys,
      webhooks,
      limiter: new FixedWindowRateLimiter(10_000),
      authEnabled: true,
      adminToken: ADMIN,
    });
    api = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api/v1`;

    const admin = new DocumentIntelligenceClient({ baseUrl, adminToken: ADMIN, maxRetries: 0 });
    readKey = (await admin.developer.keys.create({ name: 'MCP read', scopes: ['read'] })).key;
    writeKey = (await admin.developer.keys.create({ name: 'MCP write', scopes: ['read', 'write'] })).key;
  });

  afterAll(async () => {
    await webhooks.drain();
    await new Promise<void>((resolve) => api.close(() => resolve()));
    await documents.close();
  });

  async function connect(apiKey: string, readOnly: boolean) {
    const server = createMcpServer({ apiUrl: baseUrl, apiKey, readOnly, clientOptions: { maxRetries: 0 } });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientTransport);
    return { client, close: async () => { await client.close(); await server.close(); } };
  }

  function textOf(result: unknown): string {
    const content = (result as { content: Array<{ type: string; text: string }> }).content;
    return content.map((c) => c.text).join('\n');
  }

  it('hides write tools in read-only mode', async () => {
    const full = await connect(writeKey, false);
    const readOnly = await connect(writeKey, true);
    try {
      const fullNames = (await full.client.listTools()).tools.map((t) => t.name);
      const readNames = (await readOnly.client.listTools()).tools.map((t) => t.name);
      expect(fullNames).toContain('upload_document');
      expect(fullNames).toContain('run_audit');
      expect(readNames).not.toContain('upload_document');
      expect(readNames).toContain('get_document');
      expect(readNames.length).toBeLessThan(fullNames.length);
    } finally {
      await full.close();
      await readOnly.close();
    }
  });

  it('keeps tool scopes consistent with the definitions', () => {
    const readOnlyNames = visibleTools({ readOnly: true }).map((t) => t.name);
    expect(readOnlyNames.every((name) => TOOLS.find((t) => t.name === name)?.scope === 'read')).toBe(true);
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
  });

  it('calls read tools through the API with the key it was given', async () => {
    const session = await connect(readKey, false);
    try {
      const result = await session.client.callTool({ name: 'list_documents', arguments: { limit: 5 } });
      expect(result.isError).toBeFalsy();
      expect(JSON.parse(textOf(result))).toHaveProperty('data');
    } finally {
      await session.close();
    }
  });

  it('returns a readable error when the key lacks the needed scope', async () => {
    const session = await connect(readKey, false);
    try {
      const result = await session.client.callTool({
        name: 'upload_document',
        arguments: { filename: 'a.pdf', contentBase64: Buffer.from('x').toString('base64') },
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('INSUFFICIENT_SCOPE');
    } finally {
      await session.close();
    }
  });

  it('refuses disabled tools even when called directly', async () => {
    const session = await connect(readKey, true);
    try {
      const result = await session.client.callTool({ name: 'run_audit', arguments: { documentId: 'doc_x', instructions: 'Total must equal subtotal plus tax.' } });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('disabled');
    } finally {
      await session.close();
    }
  });

  it('reports missing arguments as tool errors, not protocol errors', async () => {
    const session = await connect(writeKey, false);
    try {
      const result = await session.client.callTool({ name: 'get_document', arguments: {} });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain('documentId');
    } finally {
      await session.close();
    }
  });

  it('uploads a document through a write-scoped key and reads it back', async () => {
    const session = await connect(writeKey, false);
    try {
      const uploaded = await session.client.callTool({
        name: 'upload_document',
        arguments: { filename: 'note.txt', contentBase64: Buffer.from('Hello from MCP').toString('base64'), mimeType: 'text/plain' },
      });
      expect(uploaded.isError).toBeFalsy();
      const record = JSON.parse(textOf(uploaded)) as { id: string };
      expect(record.id).toMatch(/^doc_/);

      const fetched = await session.client.callTool({ name: 'get_document', arguments: { documentId: record.id } });
      expect(fetched.isError).toBeFalsy();
      expect(textOf(fetched)).toContain(record.id);
    } finally {
      await session.close();
    }
  });
});
