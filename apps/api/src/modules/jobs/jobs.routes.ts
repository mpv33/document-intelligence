import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../core/http-error';
import { parseOrThrow } from '../../core/validation';
import type { DocumentsService } from '../documents/documents.service';

const listJobsQuery = z.object({
  status: z.enum(['queued', 'running', 'succeeded', 'failed']).optional(),
  documentId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function createJobsRouter(documents: DocumentsService): Router {
  const router = Router();

  /** Returns a plain array, newest first. The total is in `X-Total-Count`. */
  router.get('/', async (req, res) => {
    const query = parseOrThrow(listJobsQuery, req.query);
    const { items, total } = await documents.listJobs(query);
    res.setHeader('X-Total-Count', String(total));
    res.json({ success: true, data: items });
  });

  router.get('/:id', async (req, res) => {
    const job = await documents.getJob(req.params.id);
    if (!job) {
      throw notFound('Job not found.');
    }
    res.json({ success: true, data: job });
  });

  /** Retries a failed job. Only `failed` jobs can be retried. */
  router.post('/:id/retry', async (req, res) => {
    const job = await documents.retryJob(req.params.id);
    res.status(202).json({ success: true, data: job });
  });

  return router;
}
