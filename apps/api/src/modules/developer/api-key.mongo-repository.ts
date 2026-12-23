import type { Collection, Db } from 'mongodb';
import type { ApiKeyUsageDay } from 'shared-types';
import { emptyUsageDay, type ApiKeyRepository, type StoredApiKey, type UsageIncrement } from './api-key.repository';

interface UsageDoc {
  _id: string;
  keyId: string;
  day: string;
  requests: number;
  reads: number;
  writes: number;
  errors: number;
}

export class MongoApiKeyRepository implements ApiKeyRepository {
  private readonly keys: Collection<StoredApiKey & { _id: string }>;
  private readonly usage: Collection<UsageDoc>;

  constructor(db: Db) {
    this.keys = db.collection('api_keys');
    this.usage = db.collection<UsageDoc>('api_key_usage');
  }

  async ensureIndexes(): Promise<void> {
    await this.keys.createIndex({ hash: 1 }, { unique: true });
    await this.usage.createIndex({ keyId: 1, day: -1 });
  }

  async create(key: StoredApiKey): Promise<void> {
    await this.keys.insertOne({ ...key, _id: key.id });
  }

  async findByHash(hash: string): Promise<StoredApiKey | undefined> {
    const doc = await this.keys.findOne({ hash });
    return doc ? stripId(doc) : undefined;
  }

  async findById(id: string): Promise<StoredApiKey | undefined> {
    const doc = await this.keys.findOne({ _id: id });
    return doc ? stripId(doc) : undefined;
  }

  async list(): Promise<StoredApiKey[]> {
    const docs = await this.keys.find({}).sort({ createdAt: -1 }).toArray();
    return docs.map(stripId);
  }

  async update(id: string, patch: Partial<StoredApiKey>): Promise<void> {
    await this.keys.updateOne({ _id: id }, { $set: patch });
  }

  async incrementUsage(input: UsageIncrement): Promise<void> {
    await this.usage.updateOne(
      { _id: `${input.keyId}:${input.day}` },
      {
        $setOnInsert: { keyId: input.keyId, day: input.day },
        $inc: {
          requests: 1,
          reads: input.kind === 'read' ? 1 : 0,
          writes: input.kind === 'write' ? 1 : 0,
          errors: input.error ? 1 : 0,
        },
      },
      { upsert: true },
    );
  }

  async listUsage(keyId: string, sinceDay: string): Promise<ApiKeyUsageDay[]> {
    const docs = await this.usage.find({ keyId, day: { $gte: sinceDay } }).sort({ day: -1 }).toArray();
    return docs.map((d) => {
      const day = emptyUsageDay(d.day);
      day.requests = d.requests;
      day.reads = d.reads;
      day.writes = d.writes;
      day.errors = d.errors;
      return day;
    });
  }
}

function stripId(doc: StoredApiKey & { _id: string }): StoredApiKey {
  const { _id: _ignored, ...rest } = doc;
  return rest;
}

