import type { Collection, Db, Filter } from 'mongodb';
import type { AiExecutionRecord } from 'shared-types';
import type { AiExecutionQuery, AiExecutionRepository } from './ai-execution.repository';

interface AiExecutionDoc extends Omit<AiExecutionRecord, 'id'> {
  _id: string;
}

export class AiExecutionStore implements AiExecutionRepository {
  private readonly collection: Collection<AiExecutionDoc>;

  constructor(db: Db) {
    this.collection = db.collection<AiExecutionDoc>('AiExecution');
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.collection.createIndex({ createdAt: -1 }, { name: 'AiExecution_createdAt_idx' }),
      this.collection.createIndex({ documentIds: 1, createdAt: -1 }, { name: 'AiExecution_documentIds_idx' }),
    ]);
  }

  async create(record: AiExecutionRecord): Promise<AiExecutionRecord> {
    const { id, ...rest } = record;
    await this.collection.insertOne({ _id: id, ...rest });
    return record;
  }

  async list(query: AiExecutionQuery): Promise<{ items: AiExecutionRecord[]; total: number }> {
    const filter: Filter<AiExecutionDoc> = {};
    if (query.documentId) filter.documentIds = query.documentId;
    if (query.operation) filter.operation = query.operation;

    const [docs, total] = await Promise.all([
      this.collection.find(filter).sort({ createdAt: -1 }).skip(query.offset).limit(query.limit).toArray(),
      this.collection.countDocuments(filter),
    ]);

    return {
      items: docs.map(({ _id, ...rest }) => ({ id: _id, ...rest })),
      total,
    };
  }
}
