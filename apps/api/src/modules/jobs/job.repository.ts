import type { JobPatch, JobQuery, JobRecord } from './job.model';

/**
 * Storage contract for background jobs. The MongoDB implementation lives in
 * `job.store.ts`; tests use an in-memory implementation.
 */
export interface JobRepository {
  create(job: JobRecord): Promise<JobRecord>;
  get(id: string): Promise<JobRecord | undefined>;
  list(query: JobQuery): Promise<{ items: JobRecord[]; total: number }>;
  hasActiveForDocument(documentId: string): Promise<boolean>;
  /**
   * Atomically takes the oldest due job: `queued` with `runAt <= now`, or `running`
   * with an expired lease (crash recovery). Increments `attempts` and sets the lease.
   */
  claimNext(nowIso: string, leaseUntilIso: string): Promise<JobRecord | undefined>;
  update(id: string, patch: JobPatch): Promise<void>;
  deleteForDocument(documentId: string): Promise<void>;
}
