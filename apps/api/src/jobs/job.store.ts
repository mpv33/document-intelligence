import type { Collection, Db, Filter } from 'mongodb';
import type { JobPatch, JobQuery, JobRecord } from './job.model';
import type { JobRepository } from './job.repository';

interface StoredJob {
  _id: string;
  documentId: string;
  type: 'process';
  status: JobRecord['status'];
  attempts: number;
  maxAttempts: number;
  runAt: Date;
  lockedUntil?: Date | null;
  lastError?: JobRecord['lastError'] | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date | null;
}

export class JobStore implements JobRepository {
  private readonly collection: Collection<StoredJob>;

  constructor(db: Db) {
    this.collection = db.collection<StoredJob>('Job');
  }

  async ensureIndexes(): Promise<void> {
    await this.collection.createIndexes([
      { key: { status: 1, runAt: 1 }, name: 'Job_status_runAt_idx' },
      { key: { documentId: 1 }, name: 'Job_documentId_idx' },
    ]);
  }

  async create(job: JobRecord): Promise<JobRecord> {
    await this.collection.insertOne({
      _id: job.id,
      documentId: job.documentId,
      type: job.type,
      status: job.status,
      attempts: job.attempts,
      maxAttempts: job.maxAttempts,
      runAt: new Date(job.runAt),
      lockedUntil: null,
      lastError: null,
      createdAt: new Date(job.createdAt),
      updatedAt: new Date(job.updatedAt),
      completedAt: null,
    });
    return job;
  }

  async get(id: string): Promise<JobRecord | undefined> {
    const row = await this.collection.findOne({ _id: id });
    return row ? toJob(row) : undefined;
  }

  async list(query: JobQuery): Promise<{ items: JobRecord[]; total: number }> {
    const filter: Filter<StoredJob> = {};
    if (query.status) filter.status = query.status;
    if (query.documentId) filter.documentId = query.documentId;

    const [rows, total] = await Promise.all([
      this.collection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(query.offset)
        .limit(query.limit)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);
    return { items: rows.map(toJob), total };
  }

  async hasActiveForDocument(documentId: string): Promise<boolean> {
    const row = await this.collection.findOne(
      { documentId, status: { $in: ['queued', 'running'] } },
      { projection: { _id: 1 } },
    );
    return row !== null;
  }

  async claimNext(nowIso: string, leaseUntilIso: string): Promise<JobRecord | undefined> {
    const now = new Date(nowIso);
    const row = await this.collection.findOneAndUpdate(
      {
        $or: [
          { status: 'queued', runAt: { $lte: now } },
          { status: 'running', lockedUntil: { $lte: now } },
        ],
      },
      {
        $set: { status: 'running', lockedUntil: new Date(leaseUntilIso), updatedAt: now },
        $inc: { attempts: 1 },
      },
      { sort: { runAt: 1 }, returnDocument: 'after' },
    );
    return row ? toJob(row) : undefined;
  }

  async update(id: string, patch: JobPatch): Promise<void> {
    const set: Partial<StoredJob> = { updatedAt: new Date() };
    if (patch.status !== undefined) set.status = patch.status;
    if (patch.attempts !== undefined) set.attempts = patch.attempts;
    if (patch.runAt !== undefined) set.runAt = new Date(patch.runAt);
    if (patch.lockedUntil !== undefined) set.lockedUntil = patch.lockedUntil ? new Date(patch.lockedUntil) : null;
    if (patch.lastError !== undefined) set.lastError = patch.lastError;
    if (patch.completedAt !== undefined) set.completedAt = patch.completedAt ? new Date(patch.completedAt) : null;
    await this.collection.updateOne({ _id: id }, { $set: set });
  }

  async deleteForDocument(documentId: string): Promise<void> {
    await this.collection.deleteMany({ documentId });
  }
}

function toJob(row: StoredJob): JobRecord {
  return {
    id: row._id,
    documentId: row.documentId,
    type: row.type,
    status: row.status,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    runAt: row.runAt.toISOString(),
    lockedUntil: row.lockedUntil?.toISOString(),
    lastError: row.lastError ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt?.toISOString(),
  };
}
