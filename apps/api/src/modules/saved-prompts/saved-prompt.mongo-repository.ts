import type { Collection, Db, Filter } from 'mongodb';
import type { SavedPrompt } from 'shared-types';
import type { SavedPromptRepository } from './saved-prompt.repository';

interface SavedPromptDoc extends Omit<SavedPrompt, 'id'> {
  _id: string;
}

export class SavedPromptStore implements SavedPromptRepository {
  private readonly collection: Collection<SavedPromptDoc>;

  constructor(db: Db) {
    this.collection = db.collection<SavedPromptDoc>('SavedPrompt');
  }

  async ensureIndexes(): Promise<void> {
    await this.collection.createIndex({ orgId: 1, kind: 1, createdAt: -1 }, { name: 'SavedPrompt_org_kind_idx' });
  }

  async create(prompt: SavedPrompt): Promise<SavedPrompt> {
    const { id, ...rest } = prompt;
    await this.collection.insertOne({ _id: id, ...rest });
    return prompt;
  }

  async list(orgId: string | undefined, kind?: SavedPrompt['kind']): Promise<SavedPrompt[]> {
    const filter: Filter<SavedPromptDoc> = { orgId: orgId ?? { $exists: false } };
    if (kind) filter.kind = kind;
    const docs = await this.collection.find(filter).sort({ createdAt: -1 }).limit(200).toArray();
    return docs.map(({ _id, ...rest }) => ({ id: _id, ...rest }));
  }

  async get(id: string): Promise<SavedPrompt | undefined> {
    const doc = await this.collection.findOne({ _id: id });
    if (!doc) return undefined;
    const { _id, ...rest } = doc;
    return { id: _id, ...rest };
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.collection.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }
}
