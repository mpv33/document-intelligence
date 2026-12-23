import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiEngine, AiProviderError, MockAiProvider, type AiProvider } from 'ai-engine';
import type {
  AiExecutionRecord,
  AuditConfig,
  AuditRun,
  AuditTemplate,
  DocumentRecord,
  NormalizedDocument,
} from 'shared-types';
import { createApp } from '../../apps/api/src/app';
import type { AiExecutionQuery, AiExecutionRepository } from '../../apps/api/src/modules/ai/ai-execution.repository';
import { AiService } from '../../apps/api/src/modules/ai/ai.service';
import { AuditService } from '../../apps/api/src/modules/audit/audit.service';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { InMemoryAuditConfigRepository, InMemoryAuditRunRepository } from './in-memory-audit-repositories';
import { InMemoryFileStorage } from './in-memory-file-storage';
import { InMemoryJobRepository } from './in-memory-job-repository';
import { InMemoryDocumentRepository } from './in-memory-repository';

class InMemoryAiExecutionRepository implements AiExecutionRepository {
  readonly records: AiExecutionRecord[] = [];

  async create(record: AiExecutionRecord): Promise<AiExecutionRecord> {
    this.records.unshift(record);
    return record;
  }

  async list(query: AiExecutionQuery): Promise<{ items: AiExecutionRecord[]; total: number }> {
    return { items: this.records.slice(query.offset, query.offset + query.limit), total: this.records.length };
  }
}

function makeRecord(id: string, text: string, withResult = true): DocumentRecord {
  const now = new Date().toISOString();
  const result: NormalizedDocument | undefined = withResult
    ? {
        id,
        source: { filename: `${id}.pdf`, mimeType: 'application/pdf', sizeBytes: 512, checksum: `sum_${id}` },
        status: 'completed',
        metadata: { title: id, pageCount: 1, format: 'pdf' },
        pages: [{ pageNumber: 1, text, isScanned: false, ocrApplied: false, blocks: [], tables: [], evidenceIds: [`ev_${id}_1`] }],
        text,
        tables: [],
        evidence: [{ id: `ev_${id}_1`, documentId: id, source: 'embedded-text', location: { pageNumber: 1 }, text }],
        warnings: [],
        errors: [],
        processing: { stages: [], startedAt: now, completedAt: now, durationMs: 5 },
      }
    : undefined;
  return {
    id,
    filename: `${id}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 512,
    checksum: `sum_${id}`,
    status: withResult ? 'completed' : 'queued',
    createdAt: now,
    updatedAt: now,
    result,
  };
}

const INVOICE_TEXT = 'INVOICE #42 from Acme Corp. Subtotal $800.00. Total $900.00. Due 2026-02-01.';

const CONFIG_INPUT = {
  name: 'Invoice checks',
  extractionSchema: [
    { name: 'vendor', type: 'string', required: true },
    { name: 'totalAmount', type: 'number', required: true },
    { name: 'invoiceDate', type: 'date' },
  ],
  rules: [
    { id: 'vendor', name: 'Vendor present', type: 'required_field', severity: 'high', field: 'vendor' },
    { id: 'total-range', name: 'Total under 500', type: 'numeric_range', severity: 'medium', field: 'totalAmount', max: 500 },
    { id: 'mentions-invoice', name: 'Says invoice', type: 'text_pattern', severity: 'low', pattern: 'invoice', flags: 'i', mustMatch: true },
    { id: 'ai-review', name: 'AI review', type: 'ai_anomaly', instructions: 'Flag billing anomalies.', minSeverity: 'low' },
  ],
  thresholds: { failOnSeverity: 'high' },
};

async function startServer(provider: AiProvider) {
  const repo = new InMemoryDocumentRepository();
  await repo.create(makeRecord('doc_invoice', INVOICE_TEXT));
  await repo.create(makeRecord('doc_pending', '', false));
  const documents = new DocumentsService(repo, new InMemoryFileStorage(), new InMemoryJobRepository(), { retryBaseMs: 0 });
  const executions = new InMemoryAiExecutionRepository();
  const ai = new AiService(documents, executions, new AiEngine(provider, { retryBaseMs: 0, maxRetries: 0 }));
  const audit = new AuditService(documents, ai, new InMemoryAuditConfigRepository(), new InMemoryAuditRunRepository());
  const server = createApp(documents, ai, audit).listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as AddressInfo;
  return { server, executions, baseUrl: `http://127.0.0.1:${address.port}/api/v1` };
}

function request(baseUrl: string) {
  return async <T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T; error?: { code: string } }> => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json()) as { data: T; error?: { code: string } };
    return { status: res.status, data: json.data, error: json.error };
  };
}

describe('Audit API (/api/v1/audit)', () => {
  let server: Server;
  let baseUrl: string;
  let executions: InMemoryAiExecutionRepository;
  let call: ReturnType<typeof request>;
  let config: AuditConfig;

  beforeAll(async () => {
    ({ server, baseUrl, executions } = await startServer(new MockAiProvider()));
    call = request(baseUrl);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('lists templates and documents audit endpoints in OpenAPI', async () => {
    const templates = await call<AuditTemplate[]>('GET', '/audit/templates');
    expect(templates.status).toBe(200);
    expect(templates.data.map((t) => t.id)).toEqual(['document-quality', 'invoice', 'contract']);

    const spec = (await (await fetch(`${baseUrl}/openapi.json`)).json()) as { paths: Record<string, unknown> };
    for (const path of ['/audit/templates', '/audit/configs', '/audit/configs/{id}', '/audit/configs/{id}/versions', '/audit/runs', '/audit/runs/{id}', '/audit/runs/{id}/findings/{findingId}']) {
      expect(spec.paths[path], path).toBeDefined();
    }
  });

  it('creates configs, validates them, and versions updates', async () => {
    const invalid = await call('POST', '/audit/configs', { ...CONFIG_INPUT, rules: [{ id: 'x', name: 'X', type: 'required_field', severity: 'high', field: 'nope' }] });
    expect(invalid.status).toBe(400);
    expect(invalid.error?.code).toBe('VALIDATION_ERROR');

    const created = await call<AuditConfig>('POST', '/audit/configs', CONFIG_INPUT);
    expect(created.status).toBe(201);
    expect(created.data.version).toBe(1);
    expect(created.data.rules.every((r) => r.version === 1)).toBe(true);
    config = created.data;

    const changedRules = CONFIG_INPUT.rules.map((r) => (r.id === 'total-range' ? { ...r, max: 1000 } : r));
    const updated = await call<AuditConfig>('PUT', `/audit/configs/${config.id}`, { ...CONFIG_INPUT, rules: changedRules, expectedVersion: 1 });
    expect(updated.status).toBe(200);
    expect(updated.data.version).toBe(2);
    expect(updated.data.rules.find((r) => r.id === 'total-range')?.version).toBe(2);
    expect(updated.data.rules.find((r) => r.id === 'vendor')?.version).toBe(1);

    const conflict = await call('PUT', `/audit/configs/${config.id}`, { ...CONFIG_INPUT, expectedVersion: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.error?.code).toBe('AUDIT_CONFIG_VERSION_CONFLICT');

    const versions = await call<AuditConfig[]>('GET', `/audit/configs/${config.id}/versions`);
    expect(versions.data.map((v) => v.version)).toEqual([2, 1]);
    const v1 = await call<AuditConfig>('GET', `/audit/configs/${config.id}/versions/1`);
    expect(v1.data.rules.find((r) => r.id === 'total-range')).toMatchObject({ max: 500, version: 1 });

    const list = await call<AuditConfig[]>('GET', '/audit/configs');
    expect(list.data).toHaveLength(1);
  });

  it('runs an audit with AI extraction and AI anomaly checks, preserving versions', async () => {
    const before = executions.records.length;
    const run = await call<AuditRun>('POST', '/audit/runs', { documentId: 'doc_invoice', configId: config.id });
    expect(run.status).toBe(201);
    expect(run.data.configVersion).toBe(2);
    expect(run.data.configSnapshot.rules.find((r) => r.id === 'total-range')?.version).toBe(2);
    expect(run.data.fields.vendor?.source).toBe('ai');
    expect(run.data.aiExecutionIds).toHaveLength(2);
    expect(executions.records.length - before).toBe(2);

    const aiFindings = run.data.findings.filter((f) => f.source === 'ai');
    expect(aiFindings.length).toBeGreaterThan(0);
    expect(aiFindings.every((f) => f.aiKind && f.ruleType === 'ai_anomaly')).toBe(true);
    expect(run.data.ruleResults.map((r) => r.ruleId)).toEqual(['vendor', 'total-range', 'mentions-invoice', 'ai-review']);
    expect(run.data.history[0]?.type).toBe('run_created');

    const pinned = await call<AuditRun>('POST', '/audit/runs', { documentId: 'doc_invoice', configId: config.id, configVersion: 1 });
    expect(pinned.data.configVersion).toBe(1);
  });

  it('produces identical deterministic results for provided fields without AI', async () => {
    const body = { documentId: 'doc_invoice', configId: config.id, skipAi: true, fields: { vendor: 'Acme Corp', totalAmount: '$1,900.00', invoiceDate: '2026-01-15' } };
    const first = await call<AuditRun>('POST', '/audit/runs', body);
    const second = await call<AuditRun>('POST', '/audit/runs', body);
    expect(first.data.aiExecutionIds).toEqual([]);
    expect(first.data.ruleResults).toEqual(second.data.ruleResults);
    expect(first.data.findings).toEqual(second.data.findings);
    expect(first.data.findings.map((f) => f.id)).toEqual(['fnd_total-range']);
    expect(first.data.ruleResults.find((r) => r.ruleId === 'ai-review')?.outcome).toBe('skipped');
    expect(first.data.summary.outcome).toBe('passed_with_findings');
  });

  it('records human review, history, and lists runs by document', async () => {
    const run = await call<AuditRun>('POST', '/audit/runs', {
      documentId: 'doc_invoice',
      configId: config.id,
      skipAi: true,
      fields: { vendor: '', totalAmount: 100 },
    });
    expect(run.data.summary.outcome).toBe('failed');

    const reviewed = await call<AuditRun>('PATCH', `/audit/runs/${run.data.id}/findings/fnd_vendor`, {
      status: 'dismissed',
      reviewer: 'auditor@example.com',
      note: 'Vendor shown in letterhead image.',
    });
    expect(reviewed.status).toBe(200);
    expect(reviewed.data.findings.find((f) => f.id === 'fnd_vendor')?.review.status).toBe('dismissed');
    expect(reviewed.data.summary.outcome).not.toBe('failed');
    expect(reviewed.data.history.at(-1)).toMatchObject({ type: 'finding_reviewed', fromStatus: 'open', toStatus: 'dismissed' });

    const fetched = await call<AuditRun>('GET', `/audit/runs/${run.data.id}`);
    expect(fetched.data.history).toHaveLength(2);

    const missing = await call('PATCH', `/audit/runs/${run.data.id}/findings/fnd_nope`, { status: 'confirmed' });
    expect(missing.status).toBe(404);
    const badStatus = await call('PATCH', `/audit/runs/${run.data.id}/findings/fnd_vendor`, { status: 'approved' });
    expect(badStatus.status).toBe(400);

    const res = await fetch(`${baseUrl}/audit/runs?documentId=doc_invoice&limit=2`);
    expect(Number(res.headers.get('x-total-count'))).toBeGreaterThanOrEqual(5);
  });

  it('returns 404 and 409 for missing configs, documents, and unprocessed documents', async () => {
    expect((await call('POST', '/audit/runs', { documentId: 'doc_invoice', configId: 'acfg_missing' })).status).toBe(404);
    expect((await call('POST', '/audit/runs', { documentId: 'doc_missing', configId: config.id })).status).toBe(404);
    expect((await call('POST', '/audit/runs', { documentId: 'doc_pending', configId: config.id })).status).toBe(409);
    expect((await call('POST', '/audit/runs', { documentId: 'doc_invoice', configId: config.id, configVersion: 9 })).status).toBe(404);
    expect((await call('GET', '/audit/runs/arun_missing')).status).toBe(404);
  });

  it('keeps runs after their config is deleted', async () => {
    const runs = await call<AuditRun[]>('GET', `/audit/runs?configId=${config.id}`);
    expect((await call('DELETE', `/audit/configs/${config.id}`)).status).toBe(200);
    expect((await call('GET', `/audit/configs/${config.id}`)).status).toBe(404);
    expect((await call<AuditRun>('GET', `/audit/runs/${runs.data[0]?.id}`)).status).toBe(200);
  });
});

describe('Audit API with a failing AI provider', () => {
  it('completes the run as incomplete instead of failing the request', async () => {
    const broken: AiProvider = {
      name: 'broken',
      defaultModel: 'broken-1',
      async complete() {
        throw new AiProviderError('PROVIDER_DOWN', 'Upstream failure', false, 503);
      },
    };
    const { server, baseUrl, executions } = await startServer(broken);
    const call = request(baseUrl);
    try {
      const created = await call<AuditConfig>('POST', '/audit/configs', CONFIG_INPUT);
      const run = await call<AuditRun>('POST', '/audit/runs', { documentId: 'doc_invoice', configId: created.data.id });
      expect(run.status).toBe(201);
      expect(run.data.summary.outcome).toBe('incomplete');
      expect(run.data.warnings.map((w) => w.code)).toEqual(['EXTRACTION_FAILED']);
      const outcomes = Object.fromEntries(run.data.ruleResults.map((r) => [r.ruleId, r.outcome]));
      expect(outcomes).toEqual({ vendor: 'error', 'total-range': 'error', 'mentions-invoice': 'passed', 'ai-review': 'error' });
      expect(executions.records.filter((r) => r.status === 'failed')).toHaveLength(2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
