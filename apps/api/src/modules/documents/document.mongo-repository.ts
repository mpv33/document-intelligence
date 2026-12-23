import type { Collection, Db, Filter } from 'mongodb';
import type { DocumentQuery, DocumentRepository } from './document.repository';
import type { DocumentRecord, NormalizedDocument, ProcessingStatus } from 'shared-types';

export interface StoredDocument {
  _id: string;
  orgId?: string;
  uploadedBy?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  checksum?: string;
  status: string;
  result?: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export class DocumentStore implements DocumentRepository {
  private readonly collection: Collection<StoredDocument>;

  constructor(db: Db) {
    this.collection = db.collection<StoredDocument>('Document');
  }

  async ensureIndexes(): Promise<void> {
    await this.collection.createIndexes([
      { key: { createdAt: 1 }, name: 'Document_createdAt_idx' },
      { key: { status: 1 }, name: 'Document_status_idx' },
      { key: { checksum: 1 }, name: 'Document_checksum_idx' },
      { key: { orgId: 1, createdAt: -1 }, name: 'Document_orgId_createdAt_idx' },
    ]);
  }

  async create(record: DocumentRecord): Promise<DocumentRecord> {
    const doc: StoredDocument = {
      _id: record.id,
      ...(record.orgId ? { orgId: record.orgId } : {}),
      ...(record.uploadedBy ? { uploadedBy: record.uploadedBy } : {}),
      filename: record.filename,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      checksum: record.checksum,
      status: record.status,
      result: record.result,
      createdAt: new Date(record.createdAt),
      updatedAt: new Date(record.updatedAt),
    };
    await this.collection.insertOne(doc);
    return toRecord(doc);
  }

  async list(query: DocumentQuery): Promise<{ items: DocumentRecord[]; total: number }> {
    const filter: Filter<StoredDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.orgId) filter.orgId = query.orgId;

    const [rows, total] = await Promise.all([
      this.collection
        .find(filter, { projection: { result: 0 } })
        .sort({ createdAt: -1 })
        .skip(query.offset)
        .limit(query.limit)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);
    return { items: rows.map((row) => toRecord(row, false)), total };
  }

  async get(id: string): Promise<DocumentRecord | undefined> {
    const row = await this.collection.findOne({ _id: id });
    return row ? toRecord(row) : undefined;
  }

  async findByChecksum(checksum: string, orgId?: string): Promise<DocumentRecord | undefined> {
    const row = await this.collection.findOne(
      { $or: [{ checksum }, { 'result.source.checksum': checksum }], ...(orgId ? { orgId } : {}) },
      { projection: { result: 0 } },
    );
    return row ? toRecord(row, false) : undefined;
  }

  async updateStatus(id: string, status: ProcessingStatus): Promise<void> {
    await this.collection.updateOne({ _id: id }, { $set: { status, updatedAt: new Date() } });
  }

  async saveResult(id: string, result: NormalizedDocument): Promise<void> {
    await this.collection.updateOne(
      { _id: id },
      {
        $set: {
          status: result.status,
          mimeType: result.source.mimeType,
          result,
          updatedAt: new Date(),
        },
      },
    );
  }

  async delete(id: string): Promise<boolean> {
    const res = await this.collection.deleteOne({ _id: id });
    return res.deletedCount > 0;
  }
}

function toRecord(row: StoredDocument, includeResult = true): DocumentRecord {
  return {
    id: row._id,
    ...(row.orgId ? { orgId: row.orgId } : {}),
    ...(row.uploadedBy ? { uploadedBy: row.uploadedBy } : {}),
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    checksum: row.checksum,
    status: row.status as ProcessingStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    result: includeResult && row.result ? (row.result as NormalizedDocument) : undefined,
  };
}
