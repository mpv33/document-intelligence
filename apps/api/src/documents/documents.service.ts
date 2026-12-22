import { randomUUID } from 'node:crypto';
import { createDocumentEngine, sha256, type DocumentEngine } from 'document-engine';
import type { DocumentRecord, NormalizedDocument } from 'shared-types';
import { apiConfig } from '../config';
import { logger } from '../logger';
import type { DocumentRepository } from './document.repository';
import type { OriginalFileStorage, StoredOriginal } from './file.storage';

export class DocumentsService {
  private readonly engine: DocumentEngine;

  constructor(
    private readonly store: DocumentRepository,
    private readonly files: OriginalFileStorage,
  ) {
    this.engine = createDocumentEngine({
      config: {
        maxSizeBytes: apiConfig.maxSizeBytes,
        ocrEnabled: apiConfig.ocrEnabled,
      },
    });
  }

  list(): Promise<DocumentRecord[]> {
    return this.store.list();
  }

  get(id: string): Promise<DocumentRecord | undefined> {
    return this.store.get(id);
  }

  getOriginal(id: string): Promise<StoredOriginal | undefined> {
    return this.files.get(id);
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.store.delete(id);
    if (deleted) {
      await this.files.delete(id);
    }
    return deleted;
  }

  async ingest(file: Express.Multer.File): Promise<DocumentRecord> {
    const checksum = sha256(file.buffer);
    const existing = await this.store.findByChecksum(checksum);
    if (existing) {
      if (!(await this.files.get(existing.id))) {
        await this.files.put(existing.id, {
          buffer: file.buffer,
          filename: file.originalname,
          mimeType: file.mimetype,
        });
      }
      logger.info('document_duplicate_reused', {
        documentId: existing.id,
        filename: file.originalname,
      });
      return existing;
    }

    const id = `doc_${randomUUID()}`;
    const now = new Date().toISOString();
    await this.files.put(id, {
      buffer: file.buffer,
      filename: file.originalname,
      mimeType: file.mimetype,
    });

    let record: DocumentRecord;
    try {
      record = await this.store.create({
        id,
        filename: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        checksum,
        status: 'queued',
        createdAt: now,
        updatedAt: now,
      });
    } catch (error) {
      await this.files.delete(id);
      throw error;
    }

    logger.info('document_uploaded', {
      documentId: id,
      filename: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    });

    if (process.env.VERCEL) {
      await this.process(id, file);
      return (await this.store.get(id)) ?? record;
    }

    this.process(id, file).catch((error: unknown) => {
      logger.error('document_processing_crashed', { documentId: id, error });
    });
    return record;
  }

  async close(): Promise<void> {
    await this.engine.terminate();
  }

  private async process(id: string, file: Express.Multer.File): Promise<void> {
    const startedAt = new Date().toISOString();
    await this.store.updateStatus(id, 'processing');
    logger.info('document_processing_started', { documentId: id });

    let result: NormalizedDocument;
    try {
      result = await this.engine.process({
        documentId: id,
        file: {
          buffer: file.buffer,
          filename: file.originalname,
          declaredMimeType: file.mimetype,
        },
      });
    } catch (error) {
      logger.error('document_engine_failed', { documentId: id, error });
      result = failedResult(id, file, startedAt, error);
    }

    await this.store.saveResult(id, result);
    logger.info('document_processing_finished', {
      documentId: id,
      status: result.status,
      durationMs: result.processing.durationMs,
      stages: result.processing.stages.map((stage) => `${stage.name}:${stage.status}`),
      warnings: result.warnings.length,
      errors: result.errors.length,
    });
  }
}

function failedResult(
  id: string,
  file: Express.Multer.File,
  startedAt: string,
  error: unknown,
): NormalizedDocument {
  return {
    id,
    source: {
      filename: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      checksum: '',
    },
    status: 'failed',
    metadata: { pageCount: 0 },
    pages: [],
    text: '',
    tables: [],
    evidence: [],
    warnings: [],
    errors: [
      {
        code: 'PROCESSING_FAILED',
        message: error instanceof Error ? error.message : 'Processing failed.',
        stage: 'engine',
        recoverable: true,
      },
    ],
    processing: {
      stages: [],
      startedAt,
      completedAt: new Date().toISOString(),
    },
  };
}
