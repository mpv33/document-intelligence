import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ApiKeyRecord, ApiKeyScope, ApiKeyUsage, CreateApiKeyRequest, CreatedApiKey } from 'shared-types';
import { HttpError } from '../../core/http-error';
import type { ApiKeyRepository, StoredApiKey } from './api-key.repository';

export const KEY_PREFIX = 'dik_live_';
const VALID_SCOPES: ApiKeyScope[] = ['read', 'write', 'admin'];

export function hashApiKey(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

/** Generates a 256-bit random key. Keys this strong don't need a slow hash, so SHA-256 is enough. */
export function generateApiKey(): string {
  return `${KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
}

function toPublic(key: StoredApiKey): ApiKeyRecord {
  const { hash: _hash, ...record } = key;
  return record;
}

export class ApiKeyService {
  constructor(
    private readonly repo: ApiKeyRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(request: CreateApiKeyRequest, extra: Partial<StoredApiKey> = {}): Promise<CreatedApiKey> {
    const name = request.name?.trim();
    if (!name) throw new HttpError(400, 'INVALID_KEY_NAME', 'A key name is required.');
    const scopes = [...new Set(request.scopes)].filter((s): s is ApiKeyScope => VALID_SCOPES.includes(s));
    if (scopes.length === 0) throw new HttpError(400, 'INVALID_KEY_SCOPES', 'Choose at least one scope: read, write, or admin.');

    const key = generateApiKey();
    const stored: StoredApiKey = {
      id: `key_${randomUUID()}`,
      name,
      prefix: key.slice(0, KEY_PREFIX.length + 4),
      scopes,
      createdAt: this.now().toISOString(),
      hash: hashApiKey(key),
      ...extra,
    };
    await this.repo.create(stored);
    return { key, record: toPublic(stored) };
  }

  async list(orgId?: string): Promise<ApiKeyRecord[]> {
    const all = (await this.repo.list()).map(toPublic);
    return orgId ? all.filter((k) => k.orgId === orgId) : all;
  }

  async revoke(id: string, orgId?: string): Promise<ApiKeyRecord> {
    const existing = await this.requireKey(id, orgId);
    if (existing.revokedAt) return toPublic(existing);
    const revokedAt = this.now().toISOString();
    await this.repo.update(id, { revokedAt });
    return toPublic({ ...existing, revokedAt });
  }

  /** Issues a replacement key with the same name and scopes, and revokes the old one. */
  async rotate(id: string, orgId?: string): Promise<CreatedApiKey> {
    const existing = await this.requireKey(id, orgId);
    if (existing.revokedAt) throw new HttpError(409, 'KEY_REVOKED', 'A revoked key cannot be rotated.');
    const created = await this.create(
      { name: existing.name, scopes: existing.scopes },
      { rotatedFromId: existing.id, ...(existing.orgId ? { orgId: existing.orgId } : {}) },
    );
    await this.repo.update(existing.id, { revokedAt: this.now().toISOString() });
    return created;
  }

  /** Returns the active key for a plaintext value, or undefined if unknown or revoked. */
  async authenticate(plaintext: string): Promise<StoredApiKey | undefined> {
    const key = await this.repo.findByHash(hashApiKey(plaintext));
    if (!key || key.revokedAt) return undefined;
    return key;
  }

  async touch(id: string): Promise<void> {
    await this.repo.update(id, { lastUsedAt: this.now().toISOString() });
  }

  async recordRequest(keyId: string, kind: 'read' | 'write', error: boolean): Promise<void> {
    await this.repo.incrementUsage({ keyId, day: this.now().toISOString().slice(0, 10), kind, error });
  }

  async usage(days = 30, orgId?: string): Promise<ApiKeyUsage[]> {
    const since = new Date(this.now().getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const allKeys = await this.repo.list();
    const keys = orgId ? allKeys.filter((k) => k.orgId === orgId) : allKeys;
    const result: ApiKeyUsage[] = [];
    for (const key of keys) {
      const dailyRows = await this.repo.listUsage(key.id, since);
      result.push({
        keyId: key.id,
        name: key.name,
        totalRequests: dailyRows.reduce((sum, d) => sum + d.requests, 0),
        days: dailyRows,
      });
    }
    return result;
  }

  private async requireKey(id: string, orgId?: string): Promise<StoredApiKey> {
    const key = await this.repo.findById(id);
    if (!key || (orgId && key.orgId !== orgId)) {
      throw new HttpError(404, 'API_KEY_NOT_FOUND', `API key "${id}" was not found.`);
    }
    return key;
  }
}
