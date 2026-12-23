import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app';
import { apiConfig } from '../../apps/api/src/config';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { createDocx, createTextPdf } from '../helpers';
import { InMemoryDocumentRepository } from './in-memory-repository';
import { InMemoryFileStorage } from './in-memory-file-storage';
import { InMemoryJobRepository } from './in-memory-job-repository';

// Keep test output readable. The logger reads LOG_LEVEL at call time.
process.env.LOG_LEVEL = 'silent';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

interface Envelope<T> {
  success: boolean;
  data: T;
}

describe('Documents API', () => {
  let server: Server;
  let baseUrl: string;
  let repo: InMemoryDocumentRepository;
  let files: InMemoryFileStorage;
  let service: DocumentsService;

  beforeAll(async () => {
    repo = new InMemoryDocumentRepository();
    files = new InMemoryFileStorage();
    const jobs = new InMemoryJobRepository();
    service = new DocumentsService(repo, files, jobs, { retryBaseMs: 0 });
    service.startWorker(20);
    const app = createApp(service);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await service.close();
  });

  async function upload(content: Buffer, filename: string, type: string): Promise<Response> {
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(content)], { type }), filename);
    return fetch(`${baseUrl}/documents`, { method: 'POST', body });
  }

  async function waitUntilSettled(id: string): Promise<string> {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const res = await fetch(`${baseUrl}/documents/${id}`);
      const body = (await res.json()) as Envelope<{ status: string }>;
      if (body.data.status !== 'queued' && body.data.status !== 'processing') {
        return body.data.status;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Document ${id} did not finish processing in time`);
  }

  it('reports health', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      success: true,
      data: { status: 'ok', milestone: 'developer-platform' },
    });
  });

  it('uploads a PDF, processes it, and returns the normalized result', async () => {
    const res = await upload(await createTextPdf('Invoice INV-7777'), 'invoice.pdf', 'application/pdf');
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as Envelope<{ id: string }>;

    expect(await waitUntilSettled(data.id)).toBe('completed');

    const result = await fetch(`${baseUrl}/documents/${data.id}/result`);
    expect(result.status).toBe(200);
    const body = (await result.json()) as Envelope<{
      status: string;
      text: string;
      evidence: unknown[];
      source: { mimeType: string };
    }>;
    expect(body.data.status).toBe('completed');
    expect(body.data.source.mimeType).toBe('application/pdf');
    expect(body.data.text).toContain('INV-7777');
    expect(body.data.evidence.length).toBeGreaterThan(0);
  });

  it('extracts DOCX text and tables through the API', async () => {
    const res = await upload(await createDocx(), 'memo.docx', DOCX_MIME);
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as Envelope<{ id: string }>;

    expect(await waitUntilSettled(data.id)).toBe('completed');

    const result = (await (await fetch(`${baseUrl}/documents/${data.id}/result`)).json()) as Envelope<{
      tables: unknown[];
    }>;
    expect(result.data.tables.length).toBeGreaterThan(0);
  });

  it('omits the heavy result payload from the list endpoint', async () => {
    const list = (await (await fetch(`${baseUrl}/documents`)).json()) as Envelope<
      Array<Record<string, unknown>>
    >;
    expect(list.data.length).toBeGreaterThan(0);
    for (const item of list.data) {
      expect(item).not.toHaveProperty('result');
    }
  });

  it('marks unsupported files as failed with a clear error code', async () => {
    const res = await upload(Buffer.from('hello'), 'notes.txt', 'text/plain');
    expect(res.status).toBe(201);
    const { data } = (await res.json()) as Envelope<{ id: string }>;

    expect(await waitUntilSettled(data.id)).toBe('failed');

    const result = (await (await fetch(`${baseUrl}/documents/${data.id}/result`)).json()) as Envelope<{
      errors: Array<{ code: string }>;
    }>;
    expect(result.data.errors.map((error) => error.code)).toContain('UNSUPPORTED_FILE_TYPE');
  });

  it('rejects a request without a file', async () => {
    const res = await fetch(`${baseUrl}/documents`, { method: 'POST', body: new FormData() });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, error: { code: 'FILE_REQUIRED' } });
  });

  it('rejects files above the configured size limit', async () => {
    const res = await upload(Buffer.alloc(apiConfig.maxSizeBytes + 1), 'huge.pdf', 'application/pdf');
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ success: false, error: { code: 'FILE_TOO_LARGE' } });
  });

  it('returns 404 for unknown documents on GET and DELETE', async () => {
    expect((await fetch(`${baseUrl}/documents/doc_missing`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/documents/doc_missing`, { method: 'DELETE' })).status).toBe(404);
  });

  it('returns 409 when the result is requested before processing finishes', async () => {
    const now = new Date().toISOString();
    await repo.create({
      id: 'doc_pending',
      filename: 'pending.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      status: 'processing',
      createdAt: now,
      updatedAt: now,
    });

    const res = await fetch(`${baseUrl}/documents/doc_pending/result`);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      success: false,
      error: { code: 'RESULT_NOT_READY', details: { status: 'processing' } },
    });
  });

  it('deletes a document so later reads return 404', async () => {
    const res = await upload(await createTextPdf(), 'to-delete.pdf', 'application/pdf');
    const { data } = (await res.json()) as Envelope<{ id: string }>;
    await waitUntilSettled(data.id);

    const del = await fetch(`${baseUrl}/documents/${data.id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    expect((await fetch(`${baseUrl}/documents/${data.id}`)).status).toBe(404);
    expect(files.objects.has(data.id)).toBe(false);
  });

  it('serves the original file inline with its exact bytes', async () => {
    const pdf = await createTextPdf('Original bytes');
    const res = await upload(pdf, 'original.pdf', 'application/pdf');
    const { data } = (await res.json()) as Envelope<{ id: string }>;
    await waitUntilSettled(data.id);

    const file = await fetch(`${baseUrl}/documents/${data.id}/file`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(file.headers.get('content-disposition')).toMatch(/^inline;/);
    expect(Buffer.from(await file.arrayBuffer()).equals(pdf)).toBe(true);
  });

  it('forces a download for types that cannot be previewed safely', async () => {
    const res = await upload(Buffer.from('<script>alert(1)</script>'), 'page.html', 'text/html');
    const { data } = (await res.json()) as Envelope<{ id: string }>;
    await waitUntilSettled(data.id);

    const file = await fetch(`${baseUrl}/documents/${data.id}/file`);
    expect(file.headers.get('content-type')).toBe('application/octet-stream');
    expect(file.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(file.headers.get('content-security-policy')).toBe('sandbox');
  });

  it('verifies the stored original against the processed checksum', async () => {
    const res = await upload(await createTextPdf('Integrity'), 'integrity.pdf', 'application/pdf');
    const { data } = (await res.json()) as Envelope<{ id: string }>;
    await waitUntilSettled(data.id);

    const report = (await (await fetch(`${baseUrl}/documents/${data.id}/verify`)).json()) as Envelope<{
      valid: boolean;
      sha256: string;
      expectedSha256: string;
    }>;
    expect(report.data.valid).toBe(true);
    expect(report.data.sha256).toBe(report.data.expectedSha256);
  });

  it('reports a missing original instead of failing silently', async () => {
    const now = new Date().toISOString();
    await repo.create({
      id: 'doc_no_original',
      filename: 'legacy.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      status: 'completed',
      createdAt: now,
      updatedAt: now,
    });

    const file = await fetch(`${baseUrl}/documents/doc_no_original/file`);
    expect(file.status).toBe(404);
    expect(await file.json()).toMatchObject({ error: { code: 'ORIGINAL_NOT_STORED' } });
  });

  it('returns the existing document instead of creating a duplicate for the same file', async () => {
    const pdf = await createTextPdf('Duplicate check');
    const first = (await (await upload(pdf, 'dup.pdf', 'application/pdf')).json()) as Envelope<{ id: string }>;
    await waitUntilSettled(first.data.id);
    const countAfterFirst = repo.records.size;

    const second = (await (await upload(pdf, 'dup-copy.pdf', 'application/pdf')).json()) as Envelope<{ id: string }>;
    expect(second.data.id).toBe(first.data.id);
    expect(repo.records.size).toBe(countAfterFirst);
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/nope`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: 'ROUTE_NOT_FOUND' } });
  });
});
