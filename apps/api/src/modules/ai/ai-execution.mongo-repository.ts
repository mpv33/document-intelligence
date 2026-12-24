import type { Collection, Db } from 'mongodb';
import type { AiExecutionRecord } from 'shared-types';
import type { AiExecutionRepository } from './ai-execution.repository';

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
}
