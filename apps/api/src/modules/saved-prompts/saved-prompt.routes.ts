import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { notFound } from '../../core/http-error';
import { requestCaller } from '../../core/tenancy';
import { parseOrThrow } from '../../core/validation';
import type { SavedPromptRepository } from './saved-prompt.repository';

const kindSchema = z.enum(['fields', 'audit']);

const createBody = z.object({
  kind: kindSchema,
  name: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(6_000),
});

const listQuery = z.object({ kind: kindSchema.optional() });

/** Mounted at the API prefix: /saved-prompts. Prompts are shared within an organization. */
export function createSavedPromptsRouter(prompts: SavedPromptRepository): Router {
  const router = Router();

  router.get('/saved-prompts', async (req, res) => {
    const { kind } = parseOrThrow(listQuery, req.query);
    res.json({ success: true, data: await prompts.list(requestCaller(req).orgId, kind) });
  });

  router.post('/saved-prompts', async (req, res) => {
    const body = parseOrThrow(createBody, req.body);
    const caller = requestCaller(req);
    const saved = await prompts.create({
      id: `prm_${randomUUID()}`,
      ...(caller.orgId ? { orgId: caller.orgId } : {}),
      ...(caller.userId ? { createdBy: caller.userId } : {}),
      ...body,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ success: true, data: saved });
  });

  router.delete('/saved-prompts/:id', async (req, res) => {
    const existing = await prompts.get(req.params.id);
    if (!existing || existing.orgId !== requestCaller(req).orgId) throw notFound('Saved prompt not found.');
    await prompts.delete(existing.id);
    res.json({ success: true, data: { id: existing.id, deleted: true } });
  });

  return router;
}
