import { Router } from 'express';
import { z } from 'zod';
import { requestCaller } from '../../core/tenancy';
import { parseOrThrow } from '../../core/validation';
import type { FieldsService } from './fields.service';

export const MAX_FIELD_PROMPT_CHARS = 2_000;

const runFieldsBody = z.object({
  prompt: z.string().trim().min(1).max(MAX_FIELD_PROMPT_CHARS),
});

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const reviewFieldBody = z.object({
  status: z.enum(['approved', 'edited', 'rejected']),
  editedValue: z
    .union([z.string().max(10_000), z.number(), z.boolean(), z.array(z.string().max(1_000)).max(200), z.null()])
    .optional(),
  note: z.string().trim().max(500).optional(),
});

/** Mounted at the API prefix: /documents/:id/fields. */
export function createFieldsRouter(fields: FieldsService): Router {
  const router = Router();

  router.post('/documents/:id/fields', async (req, res) => {
    const { prompt } = parseOrThrow(runFieldsBody, req.body);
    const run = await fields.run(req.params.id, prompt, requestCaller(req));
    res.status(201).json({ success: true, data: run });
  });

  router.get('/documents/:id/fields', async (req, res) => {
    const { limit } = parseOrThrow(listQuery, req.query);
    const runs = await fields.list(req.params.id, requestCaller(req), limit);
    res.json({ success: true, data: runs });
  });

  router.patch('/documents/:id/fields/:runId/values/:fieldName', async (req, res) => {
    const body = parseOrThrow(reviewFieldBody, req.body);
    const run = await fields.reviewValue(req.params.id, req.params.runId, req.params.fieldName, body, requestCaller(req));
    res.json({ success: true, data: run });
  });

  router.get('/documents/:id/suggestions', async (req, res) => {
    const suggestions = await fields.suggest(req.params.id, requestCaller(req));
    res.json({ success: true, data: suggestions });
  });

  return router;
}
