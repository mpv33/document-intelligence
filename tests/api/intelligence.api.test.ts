import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiEngine, MockAiProvider } from 'ai-engine';
import type { AiAuditRun, DocumentRecord, FieldRun, SavedPrompt } from 'shared-types';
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
import { InMemoryFileStorage } from './in-memory-file-storage';
import {
  InMemoryAiAuditRunRepository,
  InMemoryAiExecutions,
  InMemoryFieldRunRepository,
  InMemorySavedPromptRepository,
} from './in-memory-intelligence-repositories';
import { InMemoryJobRepository } from './in-memory-job-repository';
import { InMemoryDocumentRepository } from './in-memory-repository';

process.env.LOG_LEVEL = 'silent';

const INVOICE = [
  'Invoice Number: INV-7781',
  'Invoice Date: 2026-03-01',
  'Due Date: 2026-03-31',
  'Vendor: Northwind Traders',
  'Subtotal: $2,000.00',
  'Tax: $200.00',
  'Total: $2,300.00',
  'Payment terms: Net 30',
];

function makeRecord(id: string, orgId: string, lines: string[] | null): DocumentRecord {
  const now = new Date().toISOString();
  const text = (lines ?? []).join('\n');
  return {
    id,
    orgId,
    filename: `${id}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 100,
    checksum: `sum_${id}`,
    status: lines ? 'completed' : 'processing',
    createdAt: now,
    updatedAt: now,
    result: lines
      ? {
          id,
          source: { filename: `${id}.pdf`, mimeType: 'application/pdf', sizeBytes: 100, checksum: `sum_${id}` },
          status: 'completed',
          metadata: { pageCount: 1 },
          pages: [
            {
              pageNumber: 1,
              text,
              isScanned: false,
              ocrApplied: false,
              blocks: lines.map((line, idx) => ({ id: `b${idx}`, type: 'paragraph', text: line, evidenceId: `ev_${id}_${idx}` })),
              tables: [],
              evidenceIds: lines.map((_, idx) => `ev_${id}_${idx}`),
            },
          ],
          text,
          tables: [],
          evidence: lines.map((line, idx) => ({
            id: `ev_${id}_${idx}`,
            documentId: id,
            source: 'embedded-text' as const,
            location: { pageNumber: 1 },
            text: line,
          })),
          warnings: [],
          errors: [],
          processing: { stages: [], startedAt: now, completedAt: now, durationMs: 1 },
        }
      : undefined,
  };
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string; details?: { status?: string } };
}

describe('Custom fields and AI audit API', () => {
  let server: Server;
  let baseUrl: string;
  let documents: DocumentsService;
  let webhooks: WebhookService;
  let executions: InMemoryAiExecutions;
  const keysByName: Record<string, string> = {};

  beforeAll(async () => {
    const repo = new InMemoryDocumentRepository();
    await repo.create(makeRecord('doc_a', 'org_a', INVOICE));
    await repo.create(makeRecord('doc_pending', 'org_a', null));
    await repo.create(makeRecord('doc_b', 'org_b', INVOICE));

    documents = new DocumentsService(repo, new InMemoryFileStorage(), new InMemoryJobRepository(), { retryBaseMs: 0 });
    executions = new InMemoryAiExecutions();
    const ai = new AiService(executions, new AiEngine(new MockAiProvider(), { retryBaseMs: 0 }));
    const keys = new ApiKeyService(new InMemoryApiKeyRepository());
    webhooks = new WebhookService(new InMemoryWebhookRepository(), { maxAttempts: 1, retryBaseMs: 0, timeoutMs: 1000, allowPrivateNetworks: false });

    keysByName.aWrite = (await keys.create({ name: 'a rw', scopes: ['read', 'write'] }, { orgId: 'org_a' })).key;
    keysByName.aRead = (await keys.create({ name: 'a ro', scopes: ['read'] }, { orgId: 'org_a' })).key;
    keysByName.bWrite = (await keys.create({ name: 'b rw', scopes: ['read', 'write'] }, { orgId: 'org_b' })).key;

    const app = createApp(
      documents,
      ai,
      { keys, webhooks, limiter: new FixedWindowRateLimiter(10_000), authEnabled: true, adminToken: 'admin-token' },
      {
        fields: new FieldsService(documents, ai, new InMemoryFieldRunRepository()),
        aiAudits: new AiAuditService(documents, ai, new InMemoryAiAuditRunRepository()),
        savedPrompts: new InMemorySavedPromptRepository(),
      },
    );
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  });

  afterAll(async () => {
    await webhooks.drain();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await documents.close();
  });

  async function call<T>(key: string, method: string, path: string, body?: unknown) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${keysByName[key]}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as Envelope<T> };
  }

  it('extracts custom fields from a prompt with evidence and null reasons, and records the run', async () => {
    const { status, body } = await call<FieldRun>('aWrite', 'POST', '/documents/doc_a/fields', {
      prompt: 'Get the invoice number, vendor, total amount, due date and PO number',
    });
    expect(status).toBe(201);
    const run = body.data;
    expect(run.id).toMatch(/^fld_/);
    expect(run.orgId).toBe('org_a');
    expect(run.fields.map((field) => field.name)).toEqual(['invoiceNumber', 'vendor', 'totalAmount', 'dueDate', 'poNumber']);
    expect(run.values.invoiceNumber).toEqual({ value: 'INV-7781', confidence: 0.94, evidenceIds: ['ev_doc_a_0'] });
    expect(run.values.totalAmount).toEqual({ value: 2300, confidence: 0.94, evidenceIds: ['ev_doc_a_6'] });
    expect(run.values.dueDate?.value).toBe('2026-03-31');
    expect(run.values.poNumber?.value).toBeNull();
    expect(run.values.poNumber?.reason).toBeTruthy();
    expect(run.model).toBe('mock-deterministic-v1');
    expect(run.promptVersion).toBe('custom-fields-interpret@1.0.0 + custom-fields-answer@1.0.0');
    expect(run.contextTrimmed).toBe(false);

    const history = await call<FieldRun[]>('aRead', 'GET', '/documents/doc_a/fields');
    expect(history.status).toBe(200);
    expect(history.body.data[0]?.id).toBe(run.id);

    const operations = executions.records.filter((record) => record.documentIds.includes('doc_a')).map((record) => record.operation);
    expect(operations).toEqual(expect.arrayContaining(['field_interpret', 'field_answer']));
  });

  it('validates the prompt and enforces scopes', async () => {
    expect((await call('aWrite', 'POST', '/documents/doc_a/fields', { prompt: '  ' })).status).toBe(400);
    expect((await call('aWrite', 'POST', '/documents/doc_a/fields', { prompt: 'x'.repeat(2001) })).status).toBe(400);
    const readOnly = await call('aRead', 'POST', '/documents/doc_a/fields', { prompt: 'vendor' });
    expect(readOnly.status).toBe(403);
    expect(readOnly.body.error?.code).toBe('INSUFFICIENT_SCOPE');
  });

  it('requires the write scope for suggestions, since they can start a model call', async () => {
    const readOnly = await call('aRead', 'GET', '/documents/doc_a/suggestions');
    expect(readOnly.status).toBe(403);
    expect(readOnly.body.error?.code).toBe('INSUFFICIENT_SCOPE');
    expect((await call('aWrite', 'GET', '/documents/doc_a/suggestions')).status).toBe(200);
  });

  it('rejects reviews of unknown or inherited field names and oversized edits', async () => {
    const { body } = await call<FieldRun>('aWrite', 'POST', '/documents/doc_a/fields', { prompt: 'vendor' });
    const runId = body.data.id;
    for (const name of ['constructor', '__proto__', 'toString', 'missingField']) {
      const res = await call('aWrite', 'PATCH', `/documents/doc_a/fields/${runId}/values/${name}`, { status: 'approved' });
      expect(res.status).toBe(404);
    }
    const tooLong = await call('aWrite', 'PATCH', `/documents/doc_a/fields/${runId}/values/vendor`, {
      status: 'edited',
      editedValue: 'x'.repeat(10_001),
    });
    expect(tooLong.status).toBe(400);
    const edited = await call<FieldRun>('aWrite', 'PATCH', `/documents/doc_a/fields/${runId}/values/vendor`, {
      status: 'edited',
      editedValue: 'Northwind',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data.values.vendor?.value).toBe('Northwind');
  });

  it('returns the current status while a document is still processing', async () => {
    const fields = await call('aWrite', 'POST', '/documents/doc_pending/fields', { prompt: 'vendor' });
    expect(fields.status).toBe(409);
    expect(fields.body.error).toMatchObject({ code: 'RESULT_NOT_READY', details: { status: 'processing' } });
    const result = await call('aRead', 'GET', '/documents/doc_pending/result');
    expect(result.status).toBe(409);
    expect(result.body.error?.details?.status).toBe('processing');
  });

  it('runs an AI audit, computes the total in code, and updates the outcome on review', async () => {
    const { status, body } = await call<AiAuditRun>('aWrite', 'POST', '/documents/doc_a/audits', {
      instructions: 'Total must equal subtotal plus tax.\nDue date must be after the invoice date.\nPayment terms are stated.',
    });
    expect(status).toBe(201);
    const run = body.data;
    expect(run.orgId).toBe('org_a');
    expect(run.checks.map((check) => check.kind)).toEqual(['compare', 'compare', 'judgement']);
    const total = run.findings[0]!;
    expect(total).toMatchObject({ result: 'failed', severity: 'high', computed: { left: 2300, right: 2200 } });
    expect(run.findings[1]?.result).toBe('passed');
    expect(run.findings[2]?.result).toBe('passed');
    expect(run.outcome).toBe('failed');

    const forbidden = await call('aRead', 'PATCH', `/audits/${run.id}/findings/${total.id}`, { status: 'dismissed' });
    expect(forbidden.status).toBe(403);

    const reviewed = await call<AiAuditRun>('aWrite', 'PATCH', `/audits/${run.id}/findings/${total.id}`, {
      status: 'dismissed',
      note: 'Shipping of 100 is included in the total.',
    });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.findings[0]?.review).toMatchObject({ status: 'dismissed', note: 'Shipping of 100 is included in the total.' });
    expect(reviewed.body.data.outcome).toBe('passed');

    const fetched = await call<AiAuditRun>('aRead', 'GET', `/audits/${run.id}`);
    expect(fetched.body.data.outcome).toBe('passed');
    const listed = await call<AiAuditRun[]>('aRead', 'GET', '/documents/doc_a/audits');
    expect(listed.body.data.map((item) => item.id)).toContain(run.id);

    expect((await call('aWrite', 'PATCH', `/audits/${run.id}/findings/fnd_missing`, { status: 'accepted' })).status).toBe(404);
  });

  it('runs starter templates and validates audit input', async () => {
    const templates = await call<Array<{ id: string }>>('aRead', 'GET', '/audit-templates');
    expect(templates.body.data.map((template) => template.id)).toEqual(['invoice', 'contract', 'document-quality']);

    const fromTemplate = await call<AiAuditRun>('aWrite', 'POST', '/documents/doc_a/audits', { templateId: 'invoice' });
    expect(fromTemplate.status).toBe(201);
    expect(fromTemplate.body.data.templateId).toBe('invoice');
    expect(fromTemplate.body.data.findings.length).toBeGreaterThanOrEqual(4);

    expect((await call('aWrite', 'POST', '/documents/doc_a/audits', {})).status).toBe(400);
    expect((await call('aWrite', 'POST', '/documents/doc_a/audits', { templateId: 'nope' })).status).toBe(400);
  });

  it('keeps documents, field runs and audit runs inside their organization', async () => {
    const audit = await call<AiAuditRun>('aWrite', 'POST', '/documents/doc_a/audits', { instructions: 'Payment terms are stated.' });
    const runId = audit.body.data.id;
    const findingId = audit.body.data.findings[0]!.id;

    expect((await call('bWrite', 'POST', '/documents/doc_a/fields', { prompt: 'vendor' })).status).toBe(404);
    expect((await call('bWrite', 'GET', '/documents/doc_a/fields')).status).toBe(404);
    expect((await call('bWrite', 'POST', '/documents/doc_a/audits', { instructions: 'x' })).status).toBe(404);
    expect((await call('bWrite', 'GET', '/documents/doc_a/audits')).status).toBe(404);
    expect((await call('bWrite', 'GET', `/audits/${runId}`)).status).toBe(404);
    expect((await call('bWrite', 'PATCH', `/audits/${runId}/findings/${findingId}`, { status: 'dismissed' })).status).toBe(404);

    expect((await call('bWrite', 'GET', '/documents/doc_a/file')).status).toBe(404);
    expect((await call('bWrite', 'GET', '/documents/doc_a/verify')).status).toBe(404);
    expect((await call('bWrite', 'POST', '/documents/doc_a/reprocess')).status).toBe(404);
    expect((await call('bWrite', 'DELETE', '/documents/doc_a')).status).toBe(404);
    expect((await call('bWrite', 'GET', '/jobs?documentId=doc_a')).status).toBe(404);
    const unscopedJobs = await call('bWrite', 'GET', '/jobs');
    expect(unscopedJobs.status).toBe(400);
    expect(unscopedJobs.body.error?.code).toBe('DOCUMENT_ID_REQUIRED');

    expect((await call('aRead', 'GET', '/documents/doc_a')).status).toBe(200);
  });

  it('does not mount the removed /ai, /audit and /agents routes', async () => {
    for (const [method, path] of [
      ['POST', '/ai/documents/doc_a/summarize'],
      ['GET', '/ai/executions'],
      ['GET', '/audit/configs'],
      ['POST', '/audit/runs'],
      ['GET', '/agents/workflows'],
    ] as const) {
      const res = await call('bWrite', method, path, method === 'POST' ? { documentId: 'doc_a' } : undefined);
      expect(res.status).toBe(404);
      expect(res.body.error?.code).toBe('ROUTE_NOT_FOUND');
    }
  });

  it('saves prompts per organization', async () => {
    const created = await call<SavedPrompt>('aWrite', 'POST', '/saved-prompts', {
      kind: 'fields',
      name: 'Invoice basics',
      text: 'invoice number, vendor, total',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.orgId).toBe('org_a');

    const mine = await call<SavedPrompt[]>('aRead', 'GET', '/saved-prompts?kind=fields');
    expect(mine.body.data.map((prompt) => prompt.name)).toEqual(['Invoice basics']);
    const theirs = await call<SavedPrompt[]>('bWrite', 'GET', '/saved-prompts');
    expect(theirs.body.data).toEqual([]);

    expect((await call('bWrite', 'DELETE', `/saved-prompts/${created.body.data.id}`)).status).toBe(404);
    expect((await call('aWrite', 'DELETE', `/saved-prompts/${created.body.data.id}`)).status).toBe(200);
  });

  it('documents the new endpoints in OpenAPI', async () => {
    const spec = (await (await fetch(`${baseUrl}/openapi.json`)).json()) as { paths: Record<string, unknown> };
    for (const path of ['/documents/{id}/fields', '/documents/{id}/audits', '/audits/{runId}', '/audits/{runId}/findings/{findingId}', '/audit-templates', '/saved-prompts']) {
      expect(spec.paths[path]).toBeDefined();
    }
  });
});
