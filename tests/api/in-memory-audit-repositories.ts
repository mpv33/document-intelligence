import type { AuditConfig, AuditRun } from 'shared-types';
import type {
  AuditConfigRepository,
  AuditRunQuery,
  AuditRunRepository,
  PageQuery,
} from '../../apps/api/src/modules/audit/audit.repository';

const clone = <T>(value: T): T => structuredClone(value);

export class InMemoryAuditConfigRepository implements AuditConfigRepository {
  private readonly configs = new Map<string, AuditConfig>();
  private readonly versions: AuditConfig[] = [];

  async create(config: AuditConfig): Promise<void> {
    this.configs.set(config.id, clone(config));
    this.versions.push(clone(config));
  }

  async get(id: string): Promise<AuditConfig | undefined> {
    const config = this.configs.get(id);
    return config ? clone(config) : undefined;
  }

  async getVersion(id: string, version: number): Promise<AuditConfig | undefined> {
    const config = this.versions.find((c) => c.id === id && c.version === version);
    return config ? clone(config) : undefined;
  }

  async listVersions(id: string): Promise<AuditConfig[]> {
    return this.versions.filter((c) => c.id === id).sort((a, b) => b.version - a.version).map(clone);
  }

  async list(query: PageQuery): Promise<{ items: AuditConfig[]; total: number }> {
    const all = [...this.configs.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { items: all.slice(query.offset, query.offset + query.limit).map(clone), total: all.length };
  }

  async update(config: AuditConfig, expectedVersion: number): Promise<boolean> {
    if (this.configs.get(config.id)?.version !== expectedVersion) return false;
    this.configs.set(config.id, clone(config));
    this.versions.push(clone(config));
    return true;
  }

  async delete(id: string): Promise<boolean> {
    const existed = this.configs.delete(id);
    for (let i = this.versions.length - 1; i >= 0; i -= 1) {
      if (this.versions[i]?.id === id) this.versions.splice(i, 1);
    }
    return existed;
  }
}

export class InMemoryAuditRunRepository implements AuditRunRepository {
  private readonly runs: AuditRun[] = [];

  async create(run: AuditRun): Promise<void> {
    this.runs.unshift(clone(run));
  }

  async get(id: string): Promise<AuditRun | undefined> {
    const run = this.runs.find((r) => r.id === id);
    return run ? clone(run) : undefined;
  }

  async list(query: AuditRunQuery): Promise<{ items: AuditRun[]; total: number }> {
    const filtered = this.runs.filter(
      (r) => (!query.documentId || r.documentId === query.documentId) && (!query.configId || r.configId === query.configId),
    );
    return { items: filtered.slice(query.offset, query.offset + query.limit).map(clone), total: filtered.length };
  }

  async update(run: AuditRun): Promise<void> {
    const index = this.runs.findIndex((r) => r.id === run.id);
    if (index >= 0) this.runs[index] = clone(run);
  }
}
