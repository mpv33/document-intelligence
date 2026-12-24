import { Router, type Request } from 'express';
import { z } from 'zod';
import { HttpError, notFound } from '../../core/http-error';
import { requestOrgId } from '../../core/tenancy';
import { parseOrThrow } from '../../core/validation';
import type { DocumentsService } from '../documents/documents.service';
import type { JobRecord } from './job.model';

const listJobsQuery = z.object({
  status: z.enum(['queued', 'running', 'succeeded', 'failed']).optional(),
  documentId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function createJobsRouter(documents: DocumentsService): Router {
  const router = Router();

  /** A job is visible only when its document belongs to the caller's organization. */
  async function requireJob(req: Request): Promise<JobRecord> {
    const job = await documents.getJob(String(req.params.id));
    if (!job || !(await documents.get(job.documentId, requestOrgId(req)))) {
      throw notFound('Job not found.');
    }
    return job;
  }

  /** Returns a plain array, newest first. The total is in `X-Total-Count`. */
  router.get('/', async (req, res) => {
    const query = parseOrThrow(listJobsQuery, req.query);
    const orgId = requestOrgId(req);
    if (orgId) {
      if (!query.documentId) {
        throw new HttpError(400, 'DOCUMENT_ID_REQUIRED', 'Pass documentId to list jobs for one of your documents.');
      }
      if (!(await documents.get(query.documentId, orgId))) {
        throw notFound();
      }
    }
    const { items, total } = await documents.listJobs(query);
    res.setHeader('X-Total-Count', String(total));
    res.json({ success: true, data: items });
  });

  router.get('/:id', async (req, res) => {
    const job = await requireJob(req);
    res.json({ success: true, data: job });
  });

  /** Retries a failed job. Only `failed` jobs can be retried. */
  router.post('/:id/retry', async (req, res) => {
    await requireJob(req);
    const job = await documents.retryJob(req.params.id);
    res.status(202).json({ success: true, data: job });
  });

  return router;
}
