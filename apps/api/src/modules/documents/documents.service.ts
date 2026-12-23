import { randomUUID } from 'node:crypto';
import { createDocumentEngine, sha256, type DocumentEngine } from 'document-engine';
import type { DocumentRecord, NormalizedDocument } from 'shared-types';
import { apiConfig } from '../../config';
import { NonRetryableError } from '../jobs/job.errors';
import type { JobError, JobQuery, JobRecord } from '../jobs/job.model';
import type { JobRepository } from '../jobs/job.repository';
import { JobWorker } from '../jobs/job.worker';
import type { EventSink } from '../../core/event-bus';
import { HttpError, notFound } from '../../core/http-error';
import { logger } from '../../core/logger';
import type { DocumentQuery, DocumentRepository } from './document.repository';
import type { OriginalFileStorage, StoredOriginal } from './file.storage';

export interface DocumentsServiceOptions {
  maxAttempts?: number;
  retryBaseMs?: number;
  leaseMs?: number;
  /** Receives `document.processed` / `document.failed` after a result is saved. */
  events?: EventSink;
}

/**
 * Owns document lifecycle: upload (dedupe + original + job), processing (run by the job worker),
 * reprocessing, and job inspection/retry.
 */
export class DocumentsService {
  private readonly engine: DocumentEngine;
  private readonly worker: JobWorker;
  private readonly maxAttempts: number;
  private readonly events?: EventSink;

  constructor(
    private readonly store: DocumentRepository,
    private readonly files: OriginalFileStorage,
    private readonly jobs: JobRepository,
    options: DocumentsServiceOptions = {},
  ) {
    this.engine = createDocumentEngine({
      config: {
        maxSizeBytes: apiConfig.maxSizeBytes,
        ocrEnabled: apiConfig.ocrEnabled,
      },
    });
    this.maxAttempts = options.maxAttempts ?? apiConfig.jobMaxAttempts;
    this.events = options.events;
    this.worker = new JobWorker(jobs, this, {
      leaseMs: options.leaseMs ?? apiConfig.jobLeaseMs,
      retryBaseMs: options.retryBaseMs ?? apiConfig.jobRetryBaseMs,
    });
  }

  /** Starts the background poll loop (local server). Not needed on Vercel. */
  startWorker(pollMs = apiConfig.workerPollMs): void {
    this.worker.start(pollMs);
  }

  async list(query: DocumentQuery, orgId?: string): Promise<{ items: DocumentRecord[]; total: number }> {
    return this.store.list(orgId ? { ...query, orgId } : query);
  }

  async get(id: string, orgId?: string): Promise<DocumentRecord | undefined> {
    const doc = await this.store.get(id);
    if (!doc) return undefined;
    if (orgId && doc.orgId !== orgId) return undefined;
    return doc;
  }

  getOriginal(id: string): Promise<StoredOriginal | undefined> {
    return this.files.get(id);
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.store.delete(id);
    if (deleted) {
      await this.files.delete(id);
      await this.jobs.deleteForDocument(id);
    }
    return deleted;
  }

  async ingest(file: Express.Multer.File, orgId?: string, uploadedBy?: string): Promise<DocumentRecord> {
    const checksum = sha256(file.buffer);
    const existing = await this.store.findByChecksum(checksum, orgId);
    if (existing && existing.orgId === orgId) {
      if (!(await this.files.get(existing.id))) {
        await this.files.put(existing.id, {
          buffer: file.buffer,
          filename: file.originalname,
          mimeType: file.mimetype,
        });
      }
      logger.info('document_duplicate_reused', {
        documentId: existing.id,
        filename: file.originalname,
      });
      return existing;
    }

    const id = `doc_${randomUUID()}`;
    const now = new Date().toISOString();
    await this.files.put(id, {
      buffer: file.buffer,
      filename: file.originalname,
      mimeType: file.mimetype,
    });

    let record: DocumentRecord;
    try {
      record = await this.store.create({
        id,
        ...(orgId ? { orgId } : {}),
        ...(uploadedBy ? { uploadedBy } : {}),
        filename: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        checksum,
        status: 'queued',
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      await this.files.delete(id);
      throw error;
    }

    await this.jobs.create(this.newJob(id, now));
    logger.info('document_uploaded', {
      documentId: id,
      filename: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    });

    await this.runDueJobsOnServerless();
    return (await this.store.get(id)) ?? record;
  }

  /** Queues another processing run for a document that already has an original. */
  async reprocess(id: string): Promise<JobRecord> {
    const record = await this.store.get(id);
    if (!record) throw notFound();
    if (!(await this.files.get(id))) {
      throw new HttpError(404, 'ORIGINAL_NOT_STORED', 'The original file was not stored for this document.');
    }
    if (await this.jobs.hasActiveForDocument(id)) {
      throw new HttpError(409, 'JOB_ALREADY_ACTIVE', 'A processing job is already queued or running for this document.');
    }

    const job = this.newJob(id, new Date().toISOString());
    await this.jobs.create(job);
    await this.store.updateStatus(id, 'queued');
    logger.info('document_reprocess_requested', { documentId: id, jobId: job.id });

    await this.runDueJobsOnServerless();
    return (await this.jobs.get(job.id)) ?? job;
  }

  listJobs(query: JobQuery): Promise<{ items: JobRecord[]; total: number }> {
    return this.jobs.list(query);
  }

  getJob(id: string): Promise<JobRecord | undefined> {
    return this.jobs.get(id);
  }

  /** Re-queues a failed job with a fresh attempt budget. */
  async retryJob(jobId: string): Promise<JobRecord> {
    const job = await this.jobs.get(jobId);
    if (!job) throw notFound('Job not found.');
    if (job.status !== 'failed') {
      throw new HttpError(409, 'JOB_NOT_FAILED', 'Only failed jobs can be retried.', { status: job.status });
    }
    if (await this.jobs.hasActiveForDocument(job.documentId)) {
      throw new HttpError(409, 'JOB_ALREADY_ACTIVE', 'A processing job is already queued or running for this document.');
    }

    await this.jobs.update(jobId, {
      status: 'queued',
      attempts: 0,
      runAt: new Date().toISOString(),
      lockedUntil: null,
      completedAt: null,
    });
    await this.store.updateStatus(job.documentId, 'queued');
    logger.info('job_retry_requested', { jobId, documentId: job.documentId });

    await this.runDueJobsOnServerless();
    return (await this.jobs.get(jobId)) ?? job;
  }

  async close(): Promise<void> {
    this.worker.stop();
    await this.engine.terminate();
  }

  /** Called by the job worker. Throws on infrastructure failures so the job can retry. */
  async processDocument(id: string): Promise<void> {
    const record = await this.store.get(id);
    if (!record) return; // deleted while queued

    const original = await this.files.get(id);
    if (!original) {
      throw new NonRetryableError('ORIGINAL_NOT_STORED', 'The original file is missing, so it cannot be processed.');
    }

    const startedAt = new Date().toISOString();
    await this.store.updateStatus(id, 'processing');
    logger.info('document_processing_started', { documentId: id });

    let result: NormalizedDocument;
    try {
      result = await this.engine.process({
        documentId: id,
        file: {
          buffer: original.buffer,
          filename: original.filename,
          declaredMimeType: original.mimeType,
        },
      });
    } catch (error) {
      logger.error('document_engine_failed', { documentId: id, error });
      result = failedResult(record, startedAt, {
        code: 'PROCESSING_FAILED',
        message: error instanceof Error ? error.message : 'Processing failed.',
      });
    }

    await this.store.saveResult(id, result);
    this.events?.publish(result.status === 'failed' ? 'document.failed' : 'document.processed', {
      documentId: id,
      status: result.status,
    });
    logger.info('document_processing_finished', {
      documentId: id,
      status: result.status,
      durationMs: result.processing.durationMs,
      stages: result.processing.stages.map((stage) => `${stage.name}:${stage.status}`),
      warnings: result.warnings.length,
      errors: result.errors.length,
    });
  }

  /** Called by the job worker when a job gives up. Stores a failed result that explains why. */
  async markDocumentFailed(id: string, error: JobError): Promise<void> {
    const record = await this.store.get(id);
    if (!record) return;
    const now = new Date().toISOString();
    await this.store.saveResult(id, failedResult(record, now, error));
    this.events?.publish('document.failed', { documentId: id, error: { code: error.code, message: error.message } });
  }

  private newJob(documentId: string, nowIso: string): JobRecord {
    return {
      id: `job_${randomUUID()}`,
      documentId,
      type: 'process',
      status: 'queued',
      attempts: 0,
      maxAttempts: this.maxAttempts,
      runAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  /** On Vercel the function stops after responding, so run due jobs before returning. */
  private async runDueJobsOnServerless(): Promise<void> {
    if (process.env.VERCEL) {
      await this.worker.drain();
    }
  }
}

function failedResult(
  record: DocumentRecord,
  startedAt: string,
  error: { code: string; message: string },
): NormalizedDocument {
  return {
    id: record.id,
    source: {
      filename: record.filename,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      checksum: record.checksum ?? '',
    },
    status: 'failed',
    metadata: { pageCount: 0 },
    pages: [],
    text: '',
    tables: [],
    evidence: [],
    warnings: [],
    errors: [
      {
        code: error.code,
        message: error.message,
        stage: 'engine',
        recoverable: true,
      },
    ],
    processing: {
      stages: [],
      startedAt,
      completedAt: new Date().toISOString(),
    },
  };
}
