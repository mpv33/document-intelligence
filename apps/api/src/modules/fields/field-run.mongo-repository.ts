import type { Collection, Db } from 'mongodb';
import type { FieldRun } from 'shared-types';
import type { FieldRunRepository } from './field-run.repository';

interface FieldRunDoc extends Omit<FieldRun, 'id'> {
  _id: string;
}

export class FieldRunStore implements FieldRunRepository {
  private readonly collection: Collection<FieldRunDoc>;

  constructor(db: Db) {
    this.collection = db.collection<FieldRunDoc>('FieldRun');
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.collection.createIndex({ documentId: 1, createdAt: -1 }, { name: 'FieldRun_documentId_idx' }),
      this.collection.createIndex({ orgId: 1, createdAt: -1 }, { name: 'FieldRun_orgId_idx' }),
    ]);
  }

  async create(run: FieldRun): Promise<FieldRun> {
    const { id, ...rest } = run;
    await this.collection.insertOne({ _id: id, ...rest });
    return run;
  }

  async get(id: string): Promise<FieldRun | undefined> {
    const doc = await this.collection.findOne({ _id: id });
    if (!doc) return undefined;
    const { _id, ...rest } = doc;
    return { id: _id, ...rest };
  }

  async update(run: FieldRun): Promise<FieldRun> {
    const { id, ...rest } = run;
    await this.collection.replaceOne({ _id: id }, rest);
    return run;
  }

  async listForDocument(documentId: string, limit: number): Promise<FieldRun[]> {
    const docs = await this.collection.find({ documentId }).sort({ createdAt: -1 }).limit(limit).toArray();
    return docs.map(({ _id, ...rest }) => ({ id: _id, ...rest }));
  }
}
