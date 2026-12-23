import type { JobError, JobRecord, JobStatus } from 'shared-types';

export type { JobError, JobRecord, JobStatus };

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
