import type { Collection, Db } from 'mongodb';
import type { AiAuditRun } from 'shared-types';
import type { AiAuditRunRepository } from './ai-audit.repository';

interface AiAuditRunDoc extends Omit<AiAuditRun, 'id'> {
  _id: string;
}

export class AiAuditRunStore implements AiAuditRunRepository {
  private readonly collection: Collection<AiAuditRunDoc>;

  constructor(db: Db) {
    this.collection = db.collection<AiAuditRunDoc>('AiAuditRun');
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.collection.createIndex({ documentId: 1, createdAt: -1 }, { name: 'AiAuditRun_documentId_idx' }),
      this.collection.createIndex({ orgId: 1, createdAt: -1 }, { name: 'AiAuditRun_orgId_idx' }),
    ]);
  }

  async create(run: AiAuditRun): Promise<AiAuditRun> {
    const { id, ...rest } = run;
    await this.collection.insertOne({ _id: id, ...rest });
    return run;
  }

  async get(id: string): Promise<AiAuditRun | undefined> {
    const doc = await this.collection.findOne({ _id: id });
    if (!doc) return undefined;
    const { _id, ...rest } = doc;
    return { id: _id, ...rest };
  }

  async update(run: AiAuditRun): Promise<AiAuditRun> {
    const { id, ...rest } = run;
    await this.collection.replaceOne({ _id: id }, rest);
    return run;
  }

  async listForDocument(documentId: string, limit: number): Promise<AiAuditRun[]> {
    const docs = await this.collection.find({ documentId }).sort({ createdAt: -1 }).limit(limit).toArray();
    return docs.map(({ _id, ...rest }) => ({ id: _id, ...rest }));
  }
}
