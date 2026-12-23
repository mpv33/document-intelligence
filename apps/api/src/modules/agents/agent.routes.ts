import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../../core/http-error';
import type { AgentService } from './agent.service';

const startRunSchema = z.object({
  documentId: z.string().min(1),
  workflowId: z.string().min(1),
  auditConfigId: z.string().min(1).optional(),
  extractionSchema: z
    .array(
      z.object({
        name: z.string().min(1),
        type: z.enum(['string', 'number', 'boolean', 'date', 'string[]']),
        description: z.string().optional(),
        required: z.boolean().optional(),
      }),
    )
    .optional(),
});

const approveSchema = z.object({
  approved: z.boolean(),
  reviewer: z.string().max(120).optional(),
  note: z.string().max(500).optional(),
});

export function createAgentsRouter(agents: AgentService): Router {
  const router = Router();

  router.get('/workflows', async (_req, res) => {
    res.json({ success: true, data: agents.listWorkflows() });
  });

  router.post('/runs', async (req, res) => {
    const parsed = startRunSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'INVALID_AGENT_RUN_REQUEST', 'Invalid agent workflow run request.', parsed.error.flatten());
    }
    const run = await agents.startRun(parsed.data);
    res.status(201).json({ success: true, data: run });
  });

  router.get('/runs', async (req, res) => {
    const documentId = typeof req.query.documentId === 'string' ? req.query.documentId : undefined;
    const runs = await agents.listRuns(documentId);
    res.json({ success: true, data: runs });
  });

  router.get('/runs/:runId', async (req, res) => {
    const run = await agents.getRun(String(req.params.runId));
    res.json({ success: true, data: run });
  });

  router.post('/runs/:runId/approve', async (req, res) => {
    const parsed = approveSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'INVALID_APPROVAL_REQUEST', 'Invalid approval payload.', parsed.error.flatten());
    }
    const run = await agents.approveRun(String(req.params.runId), parsed.data);
    res.json({ success: true, data: run });
  });

  router.post('/runs/:runId/cancel', async (req, res) => {
    const run = await agents.cancelRun(String(req.params.runId));
    res.json({ success: true, data: run });
  });

  return router;
}
