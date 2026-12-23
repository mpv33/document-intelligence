import type { AuditConfig, AuditRun } from 'shared-types';

export interface PageQuery {
  limit: number;
  offset: number;
}

export interface AuditConfigRepository {
  /** Stores the config and its first version snapshot. */
  create(config: AuditConfig): Promise<void>;
  get(id: string): Promise<AuditConfig | undefined>;
  getVersion(id: string, version: number): Promise<AuditConfig | undefined>;
  /** Newest version first. */
  listVersions(id: string): Promise<AuditConfig[]>;
  list(query: PageQuery): Promise<{ items: AuditConfig[]; total: number }>;
  /** Replaces the config only if it is still at `expectedVersion`, and stores the new version snapshot. */
  update(config: AuditConfig, expectedVersion: number): Promise<boolean>;
  /** Deletes the config and its version history. Audit runs keep their own snapshot. */
  delete(id: string): Promise<boolean>;
}

export interface AuditRunQuery extends PageQuery {
  documentId?: string;
  configId?: string;
}

export interface AuditRunRepository {
  create(run: AuditRun): Promise<void>;
  get(id: string): Promise<AuditRun | undefined>;
  list(query: AuditRunQuery): Promise<{ items: AuditRun[]; total: number }>;
  update(run: AuditRun): Promise<void>;
}
