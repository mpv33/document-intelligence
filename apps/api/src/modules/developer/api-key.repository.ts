import type { ApiKeyRecord, ApiKeyUsageDay } from 'shared-types';

/** A key as stored: the plaintext is never persisted, only its SHA-256 hash. */
export interface StoredApiKey extends ApiKeyRecord {
  hash: string;
}

export interface UsageIncrement {
  keyId: string;
  day: string;
  kind: 'read' | 'write';
  error: boolean;
}

export interface ApiKeyRepository {
  create(key: StoredApiKey): Promise<void>;
  findByHash(hash: string): Promise<StoredApiKey | undefined>;
  findById(id: string): Promise<StoredApiKey | undefined>;
  list(): Promise<StoredApiKey[]>;
  update(id: string, patch: Partial<StoredApiKey>): Promise<void>;
  incrementUsage(input: UsageIncrement): Promise<void>;
  listUsage(keyId: string, sinceDay: string): Promise<ApiKeyUsageDay[]>;
}

export function emptyUsageDay(day: string): ApiKeyUsageDay {
  return { day, requests: 0, reads: 0, writes: 0, errors: 0 };
}

export function applyUsage(day: ApiKeyUsageDay, input: UsageIncrement): void {
  day.requests += 1;
  if (input.kind === 'read') day.reads += 1;
  else day.writes += 1;
  if (input.error) day.errors += 1;
}

export class InMemoryApiKeyRepository implements ApiKeyRepository {
  private readonly keys = new Map<string, StoredApiKey>();
  private readonly usage = new Map<string, ApiKeyUsageDay>();

  async create(key: StoredApiKey): Promise<void> {
    this.keys.set(key.id, structuredClone(key));
  }

  async findByHash(hash: string): Promise<StoredApiKey | undefined> {
    const found = [...this.keys.values()].find((k) => k.hash === hash);
    return found ? structuredClone(found) : undefined;
  }

  async findById(id: string): Promise<StoredApiKey | undefined> {
    const found = this.keys.get(id);
    return found ? structuredClone(found) : undefined;
  }

  async list(): Promise<StoredApiKey[]> {
    return [...this.keys.values()].map((k) => structuredClone(k)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async update(id: string, patch: Partial<StoredApiKey>): Promise<void> {
    const existing = this.keys.get(id);
    if (existing) this.keys.set(id, { ...existing, ...patch });
  }

  async incrementUsage(input: UsageIncrement): Promise<void> {
    const mapKey = `${input.keyId}:${input.day}`;
    const day = this.usage.get(mapKey) ?? emptyUsageDay(input.day);
    applyUsage(day, input);
    this.usage.set(mapKey, day);
  }

  async listUsage(keyId: string, sinceDay: string): Promise<ApiKeyUsageDay[]> {
    const prefix = `${keyId}:`;
    return [...this.usage.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .map(([, v]) => v)
      .filter((d) => d.day >= sinceDay)
      .sort((a, b) => b.day.localeCompare(a.day));
  }
}
