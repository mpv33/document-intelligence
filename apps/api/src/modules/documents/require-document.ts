import type { DocumentRecord, NormalizedDocument } from 'shared-types';
import { HttpError, notFound } from '../../core/http-error';
import type { DocumentsService } from './documents.service';

/** Loads a document the caller's organization owns and that has finished extraction. */
export async function requireExtractedDocument(
  documents: DocumentsService,
  documentId: string,
  orgId: string | undefined,
): Promise<{ record: DocumentRecord; result: NormalizedDocument }> {
  const record = await documents.get(documentId, orgId);
  if (!record) throw notFound();
  if (!record.result) {
    throw new HttpError(409, 'RESULT_NOT_READY', 'Processing has not completed yet.', { status: record.status });
  }
  return { record, result: record.result };
}
