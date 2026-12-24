import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { sha256 } from 'document-engine';
import { apiConfig } from '../../config';
import { HttpError, notFound } from '../../core/http-error';
import { requestOrgId } from '../../core/tenancy';
import { parseOrThrow } from '../../core/validation';
import type { DocumentsService } from './documents.service';

/** Types the browser can show inline. Everything else is forced to download as an opaque file. */
const INLINE_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/tiff',
]);

const listDocumentsQuery = z.object({
  status: z.enum(['queued', 'processing', 'completed', 'partial', 'failed']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

const originalNotStored = () =>
  new HttpError(
    404,
    'ORIGINAL_NOT_STORED',
    'The original file was not stored for this document. Re-upload it to enable preview.',
  );

export function createDocumentsRouter(documents: DocumentsService): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: apiConfig.maxSizeBytes },
  }).single('file');

  /** Returns a plain array. Use `limit` / `offset` / `status`; the total is in `X-Total-Count`. */
  router.get('/', async (req, res) => {
    const query = parseOrThrow(listDocumentsQuery, req.query);
    const orgId = requestOrgId(req);
    const { items, total } = await documents.list(query, orgId);
    res.setHeader('X-Total-Count', String(total));
    res.json({ success: true, data: items });
  });

  router.post('/', upload, async (req, res) => {
    if (!req.file) {
      throw new HttpError(400, 'FILE_REQUIRED', 'A file field named "file" is required.');
    }

    const orgId = requestOrgId(req);
    const record = await documents.ingest(req.file, orgId, req.principal?.userId);
    res.status(201).json({ success: true, data: record });
  });

  router.get('/:id', async (req, res) => {
    const orgId = requestOrgId(req);
    const record = await documents.get(req.params.id, orgId);
    if (!record) {
      throw notFound();
    }
    res.json({ success: true, data: record });
  });

  router.get('/:id/result', async (req, res) => {
    const orgId = requestOrgId(req);
    const record = await documents.get(req.params.id, orgId);
    if (!record) {
      throw notFound();
    }
    if (!record.result) {
      throw new HttpError(409, 'RESULT_NOT_READY', 'Processing has not completed yet.', {
        status: record.status,
      });
    }
    res.json({ success: true, data: record.result });
  });

  /** Queues a new processing job for an existing document. */
  router.post('/:id/reprocess', async (req, res) => {
    if (!(await documents.get(req.params.id, requestOrgId(req)))) {
      throw notFound();
    }
    const job = await documents.reprocess(req.params.id);
    res.status(202).json({ success: true, data: job });
  });

  /** Serves the real uploaded file. Use ?download=1 to force a download. */
  router.get('/:id/file', async (req, res) => {
    const record = await documents.get(req.params.id, requestOrgId(req));
    if (!record) {
      throw notFound();
    }
    const file = await documents.getOriginal(req.params.id);
    if (!file) {
      throw originalNotStored();
    }

    const previewable = INLINE_TYPES.has(file.mimeType);
    const asAttachment = req.query.download === '1' || !previewable;
    const asciiName = file.filename.replace(/[^\x20-\x7e]|"/g, '_');

    res.setHeader('Content-Type', previewable ? file.mimeType : 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${asAttachment ? 'attachment' : 'inline'}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    );
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  });

  /** Re-hashes the stored original and compares it with the checksum recorded at processing time. */
  router.get('/:id/verify', async (req, res) => {
    const record = await documents.get(req.params.id, requestOrgId(req));
    if (!record) {
      throw notFound();
    }
    if (!record.result) {
      throw new HttpError(409, 'RESULT_NOT_READY', 'Processing has not completed yet.', {
        status: record.status,
      });
    }
    const file = await documents.getOriginal(req.params.id);
    if (!file) {
      throw originalNotStored();
    }

    const actual = sha256(file.buffer);
    const expected = record.result.source.checksum;
    res.json({
      success: true,
      data: {
        documentId: record.id,
        sizeBytes: file.buffer.length,
        sha256: actual,
        expectedSha256: expected,
        valid: expected !== '' && actual === expected,
      },
    });
  });

  router.delete('/:id', async (req, res) => {
    if (!(await documents.get(req.params.id, requestOrgId(req)))) {
      throw notFound();
    }
    const deleted = await documents.delete(req.params.id);
    if (!deleted) {
      throw notFound();
    }
    res.json({ success: true, data: { id: req.params.id, deleted: true } });
  });

  return router;
}
