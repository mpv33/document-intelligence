import type { AiAuditRun } from 'shared-types';

export interface AiAuditRunRepository {
  create(run: AiAuditRun): Promise<AiAuditRun>;
  get(id: string): Promise<AiAuditRun | undefined>;
  update(run: AiAuditRun): Promise<AiAuditRun>;
  /** Newest first. */
  listForDocument(documentId: string, limit: number): Promise<AiAuditRun[]>;
}
