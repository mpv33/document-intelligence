import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiEngine, AiProviderError, MockAiProvider, type AiProvider } from 'ai-engine';
import type { AiExecutionRecord, DocumentRecord, NormalizedDocument } from 'shared-types';
import { createApp } from '../../apps/api/src/app';
import type { AiExecutionQuery, AiExecutionRepository } from '../../apps/api/src/modules/ai/ai-execution.repository';
import { AiService } from '../../apps/api/src/modules/ai/ai.service';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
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
    const filtered = this.records.filter((r) => {
      if (query.documentId && !r.documentIds.includes(query.documentId)) return false;
      if (query.operation && r.operation !== query.operation) return false;
      return true;
    });
    return {
      items: filtered.slice(query.offset, query.offset + query.limit),
      total: filtered.length,
    };
  }
}

function makeRecord(id: string, filename: string, text: string, withResult = true): DocumentRecord {
  const now = new Date().toISOString();
  const result: NormalizedDocument | undefined = withResult
    ? {
        id,
        source: { filename, mimeType: 'application/pdf', sizeBytes: 512, checksum: `sum_${id}` },
        status: 'completed',
        metadata: { title: filename, pageCount: 1, format: 'pdf' },
        pages: [
          {
            pageNumber: 1,
            text,
            isScanned: false,
            ocrApplied: false,
            blocks: [],
            tables: [],
            evidenceIds: [`ev_${id}_1`],
          },
        ],
        text,
        tables: [],
        evidence: [
          {
            id: `ev_${id}_1`,
            documentId: id,
            source: 'embedded-text',
            location: { pageNumber: 1 },
            text,
          },
        ],
        warnings: [],
        errors: [],
        processing: { stages: [], startedAt: now, completedAt: now, durationMs: 5 },
      }
    : undefined;

  return {
    id,
    filename,
    mimeType: 'application/pdf',
    sizeBytes: 512,
    checksum: `sum_${id}`,
    status: withResult ? 'completed' : 'queued',
    createdAt: now,
    updatedAt: now,
    result,
  };
}

describe('AI API (/api/v1/ai)', () => {
  let server: Server;
  let baseUrl: string;
  let executions: InMemoryAiExecutionRepository;

  beforeAll(async () => {
    const repo = new InMemoryDocumentRepository();
    await repo.create(makeRecord('doc_invoice', 'invoice.pdf', 'Invoice #42 from Acme Corp. Total $900.00.'));
    await repo.create(makeRecord('doc_memo', 'memo.pdf', 'Internal memo regarding Q2 roadmap priorities.'));
    await repo.create(makeRecord('doc_pending', 'pending.pdf', '', false));

    const documents = new DocumentsService(repo, new InMemoryFileStorage(), new InMemoryJobRepository(), {
      retryBaseMs: 0,
    });
    executions = new InMemoryAiExecutionRepository();
    const ai = new AiService(documents, executions, new AiEngine(new MockAiProvider(), { retryBaseMs: 0 }));

    const app = createApp(documents, ai);
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('exposes AI endpoints in OpenAPI spec', async () => {
    const res = await fetch(`${baseUrl}/openapi.json`);
    expect(res.status).toBe(200);
    const spec = (await res.json()) as { paths: Record<string, unknown> };
    expect(spec.paths['/ai/documents/{id}/classify']).toBeDefined();
    expect(spec.paths['/ai/documents/{id}/extract']).toBeDefined();
    expect(spec.paths['/ai/documents/{id}/summarize']).toBeDefined();
    expect(spec.paths['/ai/documents/{id}/qa']).toBeDefined();
    expect(spec.paths['/ai/documents/{id}/analyze']).toBeDefined();
    expect(spec.paths['/ai/compare']).toBeDefined();
    expect(spec.paths['/ai/executions']).toBeDefined();
  });

  it('supports classify, extract, summarize, qa, analyze, and compare', async () => {
    const post = (path: string, body: unknown) =>
      fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    const classify = await post('/ai/documents/doc_invoice/classify', { candidateLabels: ['invoice', 'memo'] });
    expect(classify.status).toBe(200);
    const classifyJson = (await classify.json()) as { success: boolean; data: { data: { label: string } } };
    expect(classifyJson.data.data.label).toBe('invoice');

    const extract = await post('/ai/documents/doc_invoice/extract', {
      schema: [{ name: 'vendor', type: 'string', required: true }],
    });
    expect(extract.status).toBe(200);

    const summarize = await post('/ai/documents/doc_invoice/summarize', {});
    expect(summarize.status).toBe(200);

    const qa = await post('/ai/documents/doc_invoice/qa', { question: 'What is the total?' });
    expect(qa.status).toBe(200);

    const analyze = await post('/ai/documents/doc_invoice/analyze', {});
    expect(analyze.status).toBe(200);

    const compare = await post('/ai/compare', { documentIds: ['doc_invoice', 'doc_memo'] });
    expect(compare.status).toBe(200);

    const list = await fetch(`${baseUrl}/ai/executions?documentId=doc_invoice`);
    expect(list.status).toBe(200);
    expect(Number(list.headers.get('x-total-count'))).toBeGreaterThanOrEqual(6);
  });

  it('validates input and returns 400, 404, 409 appropriately', async () => {
    const badQa = await fetch(`${baseUrl}/ai/documents/doc_invoice/qa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '   ' }),
    });
    expect(badQa.status).toBe(400);

    const badExtract = await fetch(`${baseUrl}/ai/documents/doc_invoice/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schema: [] }),
    });
    expect(badExtract.status).toBe(400);

    const notFound = await fetch(`${baseUrl}/ai/documents/doc_missing/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(notFound.status).toBe(404);

    const notReady = await fetch(`${baseUrl}/ai/documents/doc_pending/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(notReady.status).toBe(409);
  });

  it('returns 502 and records failed execution when provider fails', async () => {
    const repo = new InMemoryDocumentRepository();
    await repo.create(makeRecord('doc_fail', 'fail.pdf', 'Sample text.'));
    const documents = new DocumentsService(repo, new InMemoryFileStorage(), new InMemoryJobRepository());
    const failExecutions = new InMemoryAiExecutionRepository();
    const brokenProvider: AiProvider = {
      name: 'broken',
      defaultModel: 'broken-1',
      async complete() {
        throw new AiProviderError('PROVIDER_DOWN', 'Upstream failure', false, 503);
      },
    };
    const ai = new AiService(documents, failExecutions, new AiEngine(brokenProvider, { maxRetries: 0 }));
    const failServer = createApp(documents, ai).listen(0);
    await new Promise<void>((resolve) => failServer.once('listening', resolve));
    const addr = failServer.address() as AddressInfo;

    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/v1/ai/documents/doc_fail/summarize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(502);
      expect(failExecutions.records).toHaveLength(1);
      expect(failExecutions.records[0]?.status).toBe('failed');
      expect(failExecutions.records[0]?.error?.code).toBe('PROVIDER_DOWN');
    } finally {
      await new Promise<void>((resolve) => failServer.close(() => resolve()));
    }
  });
});
