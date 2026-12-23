export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface JobError {
  code: string;
  message: string;
}

/** A unit of background work. Currently only document processing. */
export interface JobRecord {
  id: string;
  documentId: string;
  type: 'process';
  status: JobStatus;
  /** Attempts started so far, including the current one. */
  attempts: number;
  maxAttempts: number;
  /** Earliest time the job may run (ISO 8601). */
  runAt: string;
  /** Lock expiry while running (ISO 8601). */
  lockedUntil?: string;
  lastError?: JobError;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface JobQuery {
  status?: JobStatus;
  documentId?: string;
  limit: number;
  offset: number;
}

/** Fields that can be changed on an existing job. `null` clears a field. */
export interface JobPatch {
  status?: JobStatus;
  attempts?: number;
  runAt?: string;
  lockedUntil?: string | null;
  lastError?: JobError | null;
  completedAt?: string | null;
}
