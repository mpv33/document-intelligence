import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app';
import type { StoredOriginal } from '../../apps/api/src/modules/documents/file.storage';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { createTextPdf } from '../helpers';
import { InMemoryDocumentRepository } from './in-memory-repository';
import { InMemoryFileStorage } from './in-memory-file-storage';
import { InMemoryJobRepository } from './in-memory-job-repository';

process.env.LOG_LEVEL = 'silent';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string; details?: { issues?: Array<{ path: string }> } };
}

interface JobShape {
  id: string;
  documentId: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  attempts: number;
  lastError?: { code: string; message: string };
}

/** Storage double that fails `get` a set number of times, to simulate a transient outage. */
class FlakyFileStorage extends InMemoryFileStorage {
  failGets = 0;

  override async get(id: string): Promise<StoredOriginal | undefined> {
    if (this.failGets > 0) {
      this.failGets -= 1;
      throw new Error('storage unavailable');
    }
    return super.get(id);
  }
}

describe('Jobs, retries, validation, and API docs', () => {
  let server: Server;
  let baseUrl: string;
  let repo: InMemoryDocumentRepository;
  let jobs: InMemoryJobRepository;
  let files: FlakyFileStorage;
  let service: DocumentsService;

  beforeAll(async () => {
    repo = new InMemoryDocumentRepository();
    jobs = new InMemoryJobRepository();
    files = new FlakyFileStorage();
    service = new DocumentsService(repo, files, jobs, { maxAttempts: 3, retryBaseMs: 0 });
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

  async function upload(content: Buffer, filename: string, type: string): Promise<Envelope<{ id: string }>> {
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(content)], { type }), filename);
    const res = await fetch(`${baseUrl}/documents`, { method: 'POST', body });
    expect(res.status).toBe(201);
    return (await res.json()) as Envelope<{ id: string }>;
  }

  async function getJson<T>(path: string, init?: RequestInit): Promise<{ status: number; body: Envelope<T>; headers: Headers }> {
    const res = await fetch(`${baseUrl}${path}`, init);
    return { status: res.status, body: (await res.json()) as Envelope<T>, headers: res.headers };
  }

  async function docStatus(id: string): Promise<string> {
    return (await getJson<{ status: string }>(`/documents/${id}`)).body.data.status;
  }

  /** Waits for the newest job of a document to finish (succeeded or failed). */
  async function waitUntilJobSettled(documentId: string): Promise<JobShape> {
    return waitFor(async () => {
      const { body } = await getJson<JobShape[]>(`/jobs?documentId=${documentId}&limit=1`);
      const job = body.data[0];
      return job && (job.status === 'succeeded' || job.status === 'failed') ? job : undefined;
    }, `job for ${documentId}`);
  }

  async function waitForJob(jobId: string): Promise<JobShape> {
    return waitFor(async () => {
      const { body } = await getJson<JobShape>(`/jobs/${jobId}`);
      const job = body.data;
      return job.status === 'succeeded' || job.status === 'failed' ? job : undefined;
    }, `job ${jobId}`);
  }

  it('tracks an upload as a job that succeeds on the first attempt', async () => {
    const { data } = await upload(await createTextPdf('Tracked'), 'tracked.pdf', 'application/pdf');
    const job = await waitUntilJobSettled(data.id);

    expect(job).toMatchObject({ status: 'succeeded', attempts: 1, documentId: data.id });
    expect(await docStatus(data.id)).toBe('completed');
  });

  it('retries transient storage failures with backoff and then succeeds', async () => {
    files.failGets = 2;
    const { data } = await upload(await createTextPdf('Retry me'), 'retry.pdf', 'application/pdf');
    const job = await waitUntilJobSettled(data.id);

    expect(job.status).toBe('succeeded');
    expect(job.attempts).toBe(3);
    expect(await docStatus(data.id)).toBe('completed');
  });

  it('fails the job and document after max attempts, then a manual retry succeeds', async () => {
    files.failGets = 99;
    const { data } = await upload(await createTextPdf('Will fail'), 'fail.pdf', 'application/pdf');
    const failed = await waitUntilJobSettled(data.id);

    expect(failed).toMatchObject({ status: 'failed', attempts: 3, lastError: { code: 'JOB_FAILED' } });
    expect(await docStatus(data.id)).toBe('failed');
    const result = await getJson<{ errors: Array<{ code: string }> }>(`/documents/${data.id}/result`);
    expect(result.body.data.errors[0]?.code).toBe('JOB_FAILED');

    files.failGets = 0;
    const retry = await getJson<JobShape>(`/jobs/${failed.id}/retry`, { method: 'POST' });
    expect(retry.status).toBe(202);
    const retried = await waitForJob(failed.id);

    expect(retried.status).toBe('succeeded');
    expect(await docStatus(data.id)).toBe('completed');
  });

  it('does not retry when the original file is missing', async () => {
    const now = new Date().toISOString();
    await repo.create({
      id: 'doc_orphan',
      filename: 'orphan.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
    });
    await jobs.create({
      id: 'job_orphan',
      documentId: 'doc_orphan',
      type: 'process',
      status: 'queued',
      attempts: 0,
      maxAttempts: 3,
      runAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const job = await waitUntilJobSettled('doc_orphan');
    expect(job).toMatchObject({ status: 'failed', attempts: 1, lastError: { code: 'ORIGINAL_NOT_STORED' } });
  });

  it('reprocesses a finished document on demand and records a second job', async () => {
    const { data } = await upload(await createTextPdf('Again'), 'again.pdf', 'application/pdf');
    await waitUntilJobSettled(data.id);

    const queued = await getJson<JobShape>(`/documents/${data.id}/reprocess`, { method: 'POST' });
    expect(queued.status).toBe(202);
    const second = await waitForJob(queued.body.data.id);

    expect(second.status).toBe('succeeded');
    const all = await getJson<JobShape[]>(`/jobs?documentId=${data.id}`);
    expect(all.headers.get('x-total-count')).toBe('2');
  });

  it('rejects reprocessing while a job for the document is still active', async () => {
    const now = new Date().toISOString();
    const notDueUntil = '2100-01-01T00:00:00.000Z';
    await repo.create({
      id: 'doc_busy',
      filename: 'busy.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 9,
      status: 'queued',
      createdAt: now,
      updatedAt: now,
    });
    files.objects.set('doc_busy', { buffer: Buffer.from('%PDF-1.4'), filename: 'busy.pdf', mimeType: 'application/pdf' });
    await jobs.create({
      id: 'job_busy',
      documentId: 'doc_busy',
      type: 'process',
      status: 'queued',
      attempts: 0,
      maxAttempts: 3,
      runAt: notDueUntil,
      createdAt: now,
      updatedAt: now,
    });

    const res = await getJson('/documents/doc_busy/reprocess', { method: 'POST' });
    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('JOB_ALREADY_ACTIVE');
  });

  it('validates query parameters and returns a 400 with the failing field', async () => {
    const badLimit = await getJson('/documents?limit=abc');
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.error?.code).toBe('VALIDATION_ERROR');
    expect(badLimit.body.error?.details?.issues?.[0]?.path).toBe('limit');

    expect((await getJson('/jobs?status=bogus')).status).toBe(400);
    expect((await getJson('/jobs?limit=500')).status).toBe(400);
  });

  it('paginates jobs and reports the total in X-Total-Count', async () => {
    const page = await getJson<JobShape[]>('/jobs?limit=1&offset=0');
    expect(page.status).toBe(200);
    expect(page.body.data).toHaveLength(1);
    expect(Number(page.headers.get('x-total-count'))).toBeGreaterThanOrEqual(2);
  });

  it('returns 404 for unknown jobs and 409 when retrying a job that did not fail', async () => {
    expect((await getJson('/jobs/job_missing')).status).toBe(404);

    const succeeded = await getJson<JobShape[]>('/jobs?status=succeeded&limit=1');
    const res = await getJson(`/jobs/${succeeded.body.data[0]?.id}/retry`, { method: 'POST' });
    expect(res.status).toBe(409);
    expect(res.body.error?.code).toBe('JOB_NOT_FAILED');
  });

  it('deletes a document together with its jobs', async () => {
    const { data } = await upload(await createTextPdf('Goodbye'), 'bye.pdf', 'application/pdf');
    await waitUntilJobSettled(data.id);

    const del = await getJson(`/documents/${data.id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    const remaining = await getJson<JobShape[]>(`/jobs?documentId=${data.id}`);
    expect(remaining.headers.get('x-total-count')).toBe('0');
  });

  it('serves the OpenAPI spec and a Swagger page', async () => {
    const spec = await getJson<never>('/openapi.json');
    expect(spec.status).toBe(200);
    const raw = (await (await fetch(`${baseUrl}/openapi.json`)).json()) as {
      openapi: string;
      paths: Record<string, unknown>;
    };
    expect(raw.openapi).toBe('3.0.3');
    expect(raw.paths).toHaveProperty('/documents/{id}/reprocess');
    expect(raw.paths).toHaveProperty('/jobs/{id}/retry');

    const docs = await fetch(`${baseUrl}/docs`);
    expect(docs.headers.get('content-type')).toMatch(/text\/html/);
    expect(await docs.text()).toContain('swagger-ui');
  });
});

async function waitFor<T>(check: () => Promise<T | undefined>, label: string): Promise<T> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${label}`);
}
