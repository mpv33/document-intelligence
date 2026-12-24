import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiEngine, MockAiProvider } from 'ai-engine';
import type { AiAuditRun, DocumentRecord, FieldRun } from 'shared-types';
import { createApp } from '../../apps/api/src/app';
import { FixedWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter';
import { AiService } from '../../apps/api/src/modules/ai/ai.service';
import { AiAuditService } from '../../apps/api/src/modules/ai-audits/ai-audit.service';
import { ApiKeyService } from '../../apps/api/src/modules/developer/api-key.service';
import { InMemoryApiKeyRepository } from '../../apps/api/src/modules/developer/api-key.repository';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { FieldsService } from '../../apps/api/src/modules/fields/fields.service';
import { InMemoryWebhookRepository } from '../../apps/api/src/modules/webhooks/webhook.repository';
import { WebhookService } from '../../apps/api/src/modules/webhooks/webhook.service';
import { createMcpServer } from '../../apps/mcp-server/src/server';
import { DocumentIntelligenceClient } from '../../packages/sdk/src/index';
import { InMemoryFileStorage } from '../api/in-memory-file-storage';
import {
  InMemoryAiAuditRunRepository,
  InMemoryAiExecutions,
  InMemoryFieldRunRepository,
  InMemorySavedPromptRepository,
} from '../api/in-memory-intelligence-repositories';
import { InMemoryJobRepository } from '../api/in-memory-job-repository';
import { InMemoryDocumentRepository } from '../api/in-memory-repository';

process.env.LOG_LEVEL = 'silent';

const LINES = ['Invoice Number: INV-9', 'Subtotal: 100.00', 'Tax: 10.00', 'Total: 110.00', 'Payment terms: Net 15'];

function processedDoc(): DocumentRecord {
  const now = new Date().toISOString();
  const text = LINES.join('\n');
  return {
    id: 'doc_flow',
    orgId: 'org_flow',
    filename: 'invoice.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 10,
    status: 'completed',
    createdAt: now,
    updatedAt: now,
    result: {
      id: 'doc_flow',
      source: { filename: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: 10, checksum: 'c' },
      status: 'completed',
      metadata: { pageCount: 1 },
      pages: [
        {
          pageNumber: 1,
          text,
          isScanned: false,
          ocrApplied: false,
          blocks: LINES.map((line, idx) => ({ id: `b${idx}`, type: 'paragraph', text: line, evidenceId: `ev_${idx}` })),
          tables: [],
          evidenceIds: LINES.map((_, idx) => `ev_${idx}`),
        },
      ],
      text,
      tables: [],
      evidence: LINES.map((line, idx) => ({ id: `ev_${idx}`, documentId: 'doc_flow', source: 'embedded-text' as const, location: { pageNumber: 1 }, text: line })),
      warnings: [],
      errors: [],
      processing: { stages: [], startedAt: now },
    },
  };
}

describe('Custom fields and AI audit through the SDK and MCP', () => {
  let api: Server;
  let baseUrl: string;
  let documents: DocumentsService;
  let webhooks: WebhookService;
  let writeKey: string;

  beforeAll(async () => {
    const repo = new InMemoryDocumentRepository();
    await repo.create(processedDoc());
    documents = new DocumentsService(repo, new InMemoryFileStorage(), new InMemoryJobRepository(), { retryBaseMs: 0 });
    webhooks = new WebhookService(new InMemoryWebhookRepository(), { maxAttempts: 1, retryBaseMs: 1, timeoutMs: 1000, allowPrivateNetworks: true });
    const ai = new AiService(documents, new InMemoryAiExecutions(), new AiEngine(new MockAiProvider(), { retryBaseMs: 0 }));
    const keys = new ApiKeyService(new InMemoryApiKeyRepository());
    writeKey = (await keys.create({ name: 'flow', scopes: ['read', 'write'] }, { orgId: 'org_flow' })).key;

    const app = createApp(
      documents,
      ai,
      undefined,
      undefined,
      { keys, webhooks, limiter: new FixedWindowRateLimiter(10_000), authEnabled: true, adminToken: 'flow-admin' },
      {
        fields: new FieldsService(documents, ai, new InMemoryFieldRunRepository()),
        aiAudits: new AiAuditService(documents, ai, new InMemoryAiAuditRunRepository()),
        savedPrompts: new InMemorySavedPromptRepository(),
      },
    );
    api = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api/v1`;
  });

  afterAll(async () => {
    await webhooks.drain();
    await new Promise<void>((resolve) => api.close(() => resolve()));
    await documents.close();
  });

  it('runs fields and audits with the SDK', async () => {
    const client = new DocumentIntelligenceClient({ baseUrl, apiKey: writeKey, maxRetries: 0 });
    const run = await client.documents.fields('doc_flow', 'invoice number and total');
    expect(run.values.invoiceNumber?.value).toBe('INV-9');
    expect(run.values.total?.value).toBe(110);
    expect((await client.documents.fieldRuns('doc_flow'))[0]?.id).toBe(run.id);

    const audit = await client.audits.run('doc_flow', { instructions: 'Total must equal subtotal plus tax.' });
    expect(audit.outcome).toBe('passed');
    const reviewed = await client.audits.review(audit.id, audit.findings[0]!.id, { status: 'accepted', note: 'ok' });
    expect(reviewed.findings[0]?.review?.status).toBe('accepted');
    expect((await client.audits.list('doc_flow')).map((item) => item.id)).toContain(audit.id);
    expect((await client.audits.get(audit.id)).id).toBe(audit.id);
    expect((await client.audits.templates()).length).toBe(3);
  });

  it('runs extract_fields, run_audit and get_audit as MCP tools', async () => {
    const server = createMcpServer({ apiUrl: baseUrl, apiKey: writeKey, readOnly: false, clientOptions: { maxRetries: 0 } });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(clientTransport);
    const text = (result: unknown) =>
      (result as { content: Array<{ text: string }> }).content.map((item) => item.text).join('\n');

    try {
      const fields = await client.callTool({ name: 'extract_fields', arguments: { documentId: 'doc_flow', prompt: 'payment terms' } });
      expect(fields.isError).toBeFalsy();
      expect((JSON.parse(text(fields)) as FieldRun).values.paymentTerms?.value).toBe('Net 15');

      const audit = await client.callTool({ name: 'run_audit', arguments: { documentId: 'doc_flow', templateId: 'invoice' } });
      expect(audit.isError).toBeFalsy();
      const run = JSON.parse(text(audit)) as AiAuditRun;
      expect(run.templateId).toBe('invoice');

      const fetched = await client.callTool({ name: 'get_audit', arguments: { runId: run.id } });
      expect((JSON.parse(text(fetched)) as AiAuditRun).id).toBe(run.id);

      const missingArgs = await client.callTool({ name: 'run_audit', arguments: { documentId: 'doc_flow' } });
      expect(missingArgs.isError).toBe(true);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
