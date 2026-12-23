import type { DocumentRecord, NormalizedDocument, ProcessingStatus } from 'shared-types';
import type { DocumentQuery, DocumentRepository } from '../../apps/api/src/modules/documents/document.repository';

/** Test double for the MongoDB store, with the same contract. */
export class InMemoryDocumentRepository implements DocumentRepository {
  readonly records = new Map<string, DocumentRecord>();

  async create(record: DocumentRecord): Promise<DocumentRecord> {
    this.records.set(record.id, { ...record });
    return { ...record };
  }

  async list(query: DocumentQuery): Promise<{ items: DocumentRecord[]; total: number }> {
    const matching = [...this.records.values()]
      .filter((record) => !query.status || record.status === query.status)
      .filter((record) => !query.orgId || record.orgId === query.orgId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      items: matching
        .slice(query.offset, query.offset + query.limit)
        .map(({ result: _result, ...summary }) => summary),
      total: matching.length,
    };
  }

  async get(id: string): Promise<DocumentRecord | undefined> {
    const record = this.records.get(id);
    return record ? { ...record } : undefined;
  }

  async findByChecksum(checksum: string, orgId?: string): Promise<DocumentRecord | undefined> {
    for (const record of this.records.values()) {
      if (orgId && record.orgId !== orgId) continue;
      if (record.checksum === checksum || record.result?.source.checksum === checksum) {
        const { result: _result, ...summary } = record;
        return summary;
      }
    }
    return undefined;
  }

  async updateStatus(id: string, status: ProcessingStatus): Promise<void> {
    const record = this.records.get(id);
    if (record) {
      this.records.set(id, { ...record, status, updatedAt: new Date().toISOString() });
    }
  }

  async saveResult(id: string, result: NormalizedDocument): Promise<void> {
    const record = this.records.get(id);
    if (record) {
      this.records.set(id, {
        ...record,
        status: result.status,
        mimeType: result.source.mimeType,
        result,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  async delete(id: string): Promise<boolean> {
    return this.records.delete(id);
  }
}
