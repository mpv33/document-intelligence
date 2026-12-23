import type { JobPatch, JobQuery, JobRecord } from '../../apps/api/src/modules/jobs/job.model';
import type { JobRepository } from '../../apps/api/src/modules/jobs/job.repository';

/** Test double for the MongoDB job store, with the same contract. */
export class InMemoryJobRepository implements JobRepository {
  readonly jobs = new Map<string, JobRecord>();

  async create(job: JobRecord): Promise<JobRecord> {
    this.jobs.set(job.id, { ...job });
    return { ...job };
  }

  async get(id: string): Promise<JobRecord | undefined> {
    const job = this.jobs.get(id);
    return job ? { ...job } : undefined;
  }

  async list(query: JobQuery): Promise<{ items: JobRecord[]; total: number }> {
    const matching = [...this.jobs.values()]
      .filter((job) => (!query.status || job.status === query.status) && (!query.documentId || job.documentId === query.documentId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      items: matching.slice(query.offset, query.offset + query.limit).map((job) => ({ ...job })),
      total: matching.length,
    };
  }

  async hasActiveForDocument(documentId: string): Promise<boolean> {
    return [...this.jobs.values()].some(
      (job) => job.documentId === documentId && (job.status === 'queued' || job.status === 'running'),
    );
  }

  async claimNext(nowIso: string, leaseUntilIso: string): Promise<JobRecord | undefined> {
    const due = [...this.jobs.values()]
      .filter(
        (job) =>
          (job.status === 'queued' && job.runAt <= nowIso) ||
          (job.status === 'running' && job.lockedUntil !== undefined && job.lockedUntil <= nowIso),
      )
      .sort((a, b) => a.runAt.localeCompare(b.runAt));
    const next = due[0];
    if (!next) return undefined;

    const claimed: JobRecord = {
      ...next,
      status: 'running',
      attempts: next.attempts + 1,
      lockedUntil: leaseUntilIso,
      updatedAt: nowIso,
    };
    this.jobs.set(next.id, claimed);
    return { ...claimed };
  }

  async update(id: string, patch: JobPatch): Promise<void> {
    const job = this.jobs.get(id);
    if (!job) return;
    const next: JobRecord = { ...job, updatedAt: new Date().toISOString() };
    if (patch.status !== undefined) next.status = patch.status;
    if (patch.attempts !== undefined) next.attempts = patch.attempts;
    if (patch.runAt !== undefined) next.runAt = patch.runAt;
    if (patch.lockedUntil !== undefined) next.lockedUntil = patch.lockedUntil ?? undefined;
    if (patch.lastError !== undefined) next.lastError = patch.lastError ?? undefined;
    if (patch.completedAt !== undefined) next.completedAt = patch.completedAt ?? undefined;
    this.jobs.set(id, next);
  }

  async deleteForDocument(documentId: string): Promise<void> {
    for (const [id, job] of this.jobs) {
      if (job.documentId === documentId) this.jobs.delete(id);
    }
  }
}
