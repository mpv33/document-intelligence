import type { Collection, Db, Filter } from 'mongodb';
import type { AuditConfig, AuditRun } from 'shared-types';
import type {
  AuditConfigRepository,
  AuditRunQuery,
  AuditRunRepository,
  PageQuery,
} from './audit.repository';

type Stored<T extends { id: string }> = Omit<T, 'id'> & { _id: string };

interface StoredConfigVersion extends Omit<AuditConfig, 'id'> {
  _id: string;
  configId: string;
}

function fromStored<T extends { id: string }>({ _id, ...rest }: Stored<T>): T {
  return { id: _id, ...rest } as unknown as T;
}

function fromVersion({ _id: _ignored, configId, ...rest }: StoredConfigVersion): AuditConfig {
  return { id: configId, ...rest };
}

function versionDoc(config: AuditConfig): StoredConfigVersion {
  const { id, ...rest } = config;
  return { _id: `${id}@${config.version}`, configId: id, ...rest };
}

export class AuditConfigStore implements AuditConfigRepository {
  private readonly configs: Collection<Stored<AuditConfig>>;
  private readonly versions: Collection<StoredConfigVersion>;

  constructor(db: Db) {
    this.configs = db.collection<Stored<AuditConfig>>('AuditConfig');
    this.versions = db.collection<StoredConfigVersion>('AuditConfigVersion');
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.configs.createIndex({ updatedAt: -1 }, { name: 'AuditConfig_updatedAt_idx' }),
      this.versions.createIndex({ configId: 1, version: -1 }, { name: 'AuditConfigVersion_configId_idx' }),
    ]);
  }

  async create(config: AuditConfig): Promise<void> {
    const { id, ...rest } = config;
    await this.configs.insertOne({ _id: id, ...rest });
    await this.versions.insertOne(versionDoc(config));
  }

  async get(id: string): Promise<AuditConfig | undefined> {
    const doc = await this.configs.findOne({ _id: id });
    return doc ? fromStored<AuditConfig>(doc) : undefined;
  }

  async getVersion(id: string, version: number): Promise<AuditConfig | undefined> {
    const doc = await this.versions.findOne({ _id: `${id}@${version}` });
    return doc ? fromVersion(doc) : undefined;
  }

  async listVersions(id: string): Promise<AuditConfig[]> {
    const docs = await this.versions.find({ configId: id }).sort({ version: -1 }).toArray();
    return docs.map(fromVersion);
  }

  async list(query: PageQuery): Promise<{ items: AuditConfig[]; total: number }> {
    const [docs, total] = await Promise.all([
      this.configs.find({}).sort({ updatedAt: -1 }).skip(query.offset).limit(query.limit).toArray(),
      this.configs.countDocuments({}),
    ]);
    return { items: docs.map((doc) => fromStored<AuditConfig>(doc)), total };
  }

  async update(config: AuditConfig, expectedVersion: number): Promise<boolean> {
    const { id, ...rest } = config;
    const result = await this.configs.replaceOne({ _id: id, version: expectedVersion }, rest);
    if (result.matchedCount === 0) return false;
    await this.versions.insertOne(versionDoc(config));
    return true;
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.configs.deleteOne({ _id: id });
    await this.versions.deleteMany({ configId: id });
    return result.deletedCount > 0;
  }
}

export class AuditRunStore implements AuditRunRepository {
  private readonly runs: Collection<Stored<AuditRun>>;

  constructor(db: Db) {
    this.runs = db.collection<Stored<AuditRun>>('AuditRun');
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.runs.createIndex({ documentId: 1, createdAt: -1 }, { name: 'AuditRun_documentId_idx' }),
      this.runs.createIndex({ configId: 1, createdAt: -1 }, { name: 'AuditRun_configId_idx' }),
      this.runs.createIndex({ createdAt: -1 }, { name: 'AuditRun_createdAt_idx' }),
    ]);
  }

  async create(run: AuditRun): Promise<void> {
    const { id, ...rest } = run;
    await this.runs.insertOne({ _id: id, ...rest });
  }

  async get(id: string): Promise<AuditRun | undefined> {
    const doc = await this.runs.findOne({ _id: id });
    return doc ? fromStored<AuditRun>(doc) : undefined;
  }

  async list(query: AuditRunQuery): Promise<{ items: AuditRun[]; total: number }> {
    const filter: Filter<Stored<AuditRun>> = {};
    if (query.documentId) filter.documentId = query.documentId;
    if (query.configId) filter.configId = query.configId;
    const [docs, total] = await Promise.all([
      this.runs.find(filter).sort({ createdAt: -1 }).skip(query.offset).limit(query.limit).toArray(),
      this.runs.countDocuments(filter),
    ]);
    return { items: docs.map((doc) => fromStored<AuditRun>(doc)), total };
  }

  async update(run: AuditRun): Promise<void> {
    const { id, ...rest } = run;
    await this.runs.replaceOne({ _id: id }, rest);
  }
}
