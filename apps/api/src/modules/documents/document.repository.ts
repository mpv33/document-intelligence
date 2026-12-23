import type { DocumentRecord, NormalizedDocument, ProcessingStatus } from 'shared-types';

export interface DocumentQuery {
  status?: ProcessingStatus;
  /** Restrict to one organization. Omit to list across all organizations. */
  orgId?: string;
  limit: number;
  offset: number;
}

/**
 * Storage contract for documents. The MongoDB implementation lives in
 * `document.store.ts`; tests use an in-memory implementation.
 */
export interface DocumentRepository {
  create(record: DocumentRecord): Promise<DocumentRecord>;
  list(query: DocumentQuery): Promise<{ items: DocumentRecord[]; total: number }>;
  get(id: string): Promise<DocumentRecord | undefined>;
  /** When `orgId` is given, only documents in that organization match. */
  findByChecksum(checksum: string, orgId?: string): Promise<DocumentRecord | undefined>;
  updateStatus(id: string, status: ProcessingStatus): Promise<void>;
  saveResult(id: string, result: NormalizedDocument): Promise<void>;
  delete(id: string): Promise<boolean>;
}
