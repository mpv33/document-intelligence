import { logger } from '../../core/logger';
import { NonRetryableError } from './job.errors';
import type { JobError, JobRecord } from './job.model';
import type { JobRepository } from './job.repository';

/** What the worker needs from the documents service. */
export interface JobProcessor {
  processDocument(documentId: string): Promise<void>;
  markDocumentFailed(documentId: string, error: JobError): Promise<void>;
}

export interface JobWorkerOptions {
  /** Lock duration for a running job (ms). */
  leaseMs: number;
  /** Base for exponential backoff between attempts (ms). */
  retryBaseMs: number;
}

/**
 * Runs queued jobs. Works the same in two modes:
 * - `start(pollMs)`: long-running process polls for due jobs (local dev, `main.ts`).
 * - `drain()`: run everything that is due now (Vercel, where the function stops after responding).
 */
export class JobWorker {
  private timer?: ReturnType<typeof setInterval>;
  private draining = false;

  constructor(
    private readonly jobs: JobRepository,
    private readonly processor: JobProcessor,
    private readonly options: JobWorkerOptions,
  ) {}

  start(pollMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.drain(), pollMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Runs due jobs until none are left, or `max` have run. Returns how many ran. */
  async drain(max = 25): Promise<number> {
    if (this.draining) return 0;
    this.draining = true;
    try {
      let ran = 0;
      while (ran < max && (await this.runOnce())) ran += 1;
      return ran;
    } finally {
      this.draining = false;
    }
  }

  /** Claims and runs one due job. Returns false when nothing was due. */
  async runOnce(): Promise<boolean> {
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + this.options.leaseMs);
    const job = await this.jobs.claimNext(now.toISOString(), leaseUntil.toISOString());
    if (!job) return false;

    logger.info('job_started', { jobId: job.id, documentId: job.documentId, attempt: job.attempts });
    try {
      await this.processor.processDocument(job.documentId);
      await this.jobs.update(job.id, {
        status: 'succeeded',
        lockedUntil: null,
        lastError: null,
        completedAt: new Date().toISOString(),
      });
      logger.info('job_succeeded', { jobId: job.id, attempt: job.attempts });
    } catch (error) {
      await this.handleFailure(job, error);
    }
    return true;
  }

  private async handleFailure(job: JobRecord, error: unknown): Promise<void> {
    const jobError = toJobError(error);
    const canRetry = !(error instanceof NonRetryableError) && job.attempts < job.maxAttempts;

    if (canRetry) {
      const delayMs = this.options.retryBaseMs * 2 ** (job.attempts - 1);
      const runAt = new Date(Date.now() + delayMs).toISOString();
      await this.jobs.update(job.id, { status: 'queued', runAt, lockedUntil: null, lastError: jobError });
      logger.warn('job_retry_scheduled', { jobId: job.id, attempt: job.attempts, runAt, error: jobError });
      return;
    }

    await this.jobs.update(job.id, {
      status: 'failed',
      lockedUntil: null,
      lastError: jobError,
      completedAt: new Date().toISOString(),
    });
    await this.processor.markDocumentFailed(job.documentId, jobError);
    logger.error('job_failed', { jobId: job.id, attempt: job.attempts, error: jobError });
  }
}

function toJobError(error: unknown): JobError {
  if (error instanceof NonRetryableError) {
    return { code: error.code, message: error.message };
  }
  return { code: 'JOB_FAILED', message: error instanceof Error ? error.message : 'Job failed.' };
}
