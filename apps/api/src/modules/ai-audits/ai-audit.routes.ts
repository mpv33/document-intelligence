import { Router } from 'express';
import { z } from 'zod';
import { requestCaller } from '../../core/tenancy';
import { parseOrThrow } from '../../core/validation';
import type { AiAuditService } from './ai-audit.service';

export const MAX_AUDIT_INSTRUCTION_CHARS = 6_000;

const runAuditBody = z
  .object({
    instructions: z.string().trim().max(MAX_AUDIT_INSTRUCTION_CHARS).optional(),
    templateId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((body) => Boolean(body.instructions) || Boolean(body.templateId), {
    message: 'Provide instructions or a templateId.',
  });

const reviewBody = z.object({
  status: z.enum(['accepted', 'dismissed']),
  note: z.string().trim().max(1_000).optional(),
});

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Mounted at the API prefix: /documents/:id/audits, /audits/:runId and /audit-templates. */
export function createAiAuditRouter(audits: AiAuditService): Router {
  const router = Router();

  router.get('/audit-templates', (_req, res) => {
    res.json({ success: true, data: audits.templates() });
  });

  router.post('/documents/:id/audits', async (req, res) => {
    const body = parseOrThrow(runAuditBody, req.body);
    const run = await audits.run(req.params.id, body, requestCaller(req));
    res.status(201).json({ success: true, data: run });
  });

  router.get('/documents/:id/audits', async (req, res) => {
    const { limit } = parseOrThrow(listQuery, req.query);
    res.json({ success: true, data: await audits.list(req.params.id, requestCaller(req), limit) });
  });

  router.get('/audits/:runId', async (req, res) => {
    res.json({ success: true, data: await audits.get(req.params.runId, requestCaller(req)) });
  });

  router.patch('/audits/:runId/findings/:findingId', async (req, res) => {
    const decision = parseOrThrow(reviewBody, req.body);
    const run = await audits.review(req.params.runId, req.params.findingId, decision, requestCaller(req));
    res.json({ success: true, data: run });
  });

  return router;
}
