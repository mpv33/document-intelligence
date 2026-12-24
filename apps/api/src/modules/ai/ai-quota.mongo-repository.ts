import { MongoServerError, type Collection, type Db } from 'mongodb';
import type { AiQuotaRepository } from './ai-quota.repository';

interface AiUsageDoc {
  _id: string;
  orgId: string;
  day: string;
  calls: number;
  updatedAt: Date;
  expiresAt: Date;
}

const RETENTION_DAYS = 35;

export class AiUsageStore implements AiQuotaRepository {
  private readonly collection: Collection<AiUsageDoc>;

  constructor(db: Db) {
    this.collection = db.collection<AiUsageDoc>('ai_usage');
  }

  async ensureIndexes(): Promise<void> {
    await this.collection.createIndex({ expiresAt: 1 }, { name: 'ai_usage_expiresAt_ttl', expireAfterSeconds: 0 });
  }

  async tryConsume(orgId: string, day: string, cost: number, limit: number): Promise<number | null> {
    if (cost > limit) return null;
    const id = `${orgId}:${day}`;
    const increment = () =>
      this.collection.findOneAndUpdate(
        { _id: id, calls: { $lte: limit - cost } },
        { $inc: { calls: cost }, $set: { updatedAt: new Date() } },
        { returnDocument: 'after' },
      );

    const updated = await increment();
    if (updated) return updated.calls;

    try {
      const now = new Date();
      await this.collection.insertOne({
        _id: id,
        orgId,
        day,
        calls: cost,
        updatedAt: now,
        expiresAt: new Date(Date.parse(`${day}T00:00:00.000Z`) + RETENTION_DAYS * 86_400_000),
      });
      return cost;
    } catch (error) {
      // The day's document already exists: either the quota is used up or another request created it first.
      if (error instanceof MongoServerError && error.code === 11000) {
        const retried = await increment();
        return retried ? retried.calls : null;
      }
      throw error;
    }
  }
}
