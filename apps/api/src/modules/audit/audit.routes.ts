import { Router } from 'express';
import { auditConfigInputSchema, toAuditConfigInput } from 'audit-engine';
import { z } from 'zod';
import { parseOrThrow } from '../../core/validation';
import type { AuditService } from './audit.service';

const pageQuery = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
};

const listConfigsQuerySchema = z.object(pageQuery);

const listRunsQuerySchema = z.object({
  ...pageQuery,
  documentId: z.string().min(1).optional(),
  configId: z.string().min(1).optional(),
});

const versionParamSchema = z.coerce.number().int().positive();

const updateMetaSchema = z.object({ expectedVersion: z.number().int().positive().optional() });

const runBodySchema = z.object({
  documentId: z.string().min(1),
  configId: z.string().min(1),
  configVersion: z.number().int().positive().optional(),
  fields: z.record(z.string(), z.unknown()).optional(),
  skipAi: z.boolean().optional(),
});

const reviewBodySchema = z.object({
  status: z.enum(['open', 'confirmed', 'dismissed', 'resolved']),
  reviewer: z.string().trim().min(1).max(100).optional(),
  note: z.string().trim().max(1000).optional(),
});

export function createAuditRouter(audit: AuditService): Router {
  const router = Router();

  router.get('/templates', (_req, res) => {
    res.json({ success: true, data: audit.listTemplates() });
  });

  router.get('/configs', async (req, res) => {
    const query = parseOrThrow(listConfigsQuerySchema, req.query);
    const { items, total } = await audit.listConfigs(query);
    res.setHeader('X-Total-Count', String(total));
    res.json({ success: true, data: items });
  });

  router.post('/configs', async (req, res) => {
    const input = toAuditConfigInput(parseOrThrow(auditConfigInputSchema, req.body ?? {}));
    res.status(201).json({ success: true, data: await audit.createConfig(input) });
  });

  router.get('/configs/:id', async (req, res) => {
    res.json({ success: true, data: await audit.getConfig(req.params.id as string) });
  });

  router.put('/configs/:id', async (req, res) => {
    const { expectedVersion } = parseOrThrow(updateMetaSchema, req.body ?? {});
    const input = toAuditConfigInput(parseOrThrow(auditConfigInputSchema, req.body ?? {}));
    res.json({ success: true, data: await audit.updateConfig(req.params.id as string, input, expectedVersion) });
  });

  router.delete('/configs/:id', async (req, res) => {
    await audit.deleteConfig(req.params.id as string);
    res.json({ success: true, data: { id: req.params.id, deleted: true } });
  });

  router.get('/configs/:id/versions', async (req, res) => {
    res.json({ success: true, data: await audit.listConfigVersions(req.params.id as string) });
  });

  router.get('/configs/:id/versions/:version', async (req, res) => {
    const version = parseOrThrow(versionParamSchema, req.params.version);
    res.json({ success: true, data: await audit.getConfigVersion(req.params.id as string, version) });
  });

  router.post('/runs', async (req, res) => {
    const body = parseOrThrow(runBodySchema, req.body ?? {});
    res.status(201).json({ success: true, data: await audit.runAudit(body) });
  });

  router.get('/runs', async (req, res) => {
    const query = parseOrThrow(listRunsQuerySchema, req.query);
    const { items, total } = await audit.listRuns(query);
    res.setHeader('X-Total-Count', String(total));
    res.json({ success: true, data: items });
  });

  router.get('/runs/:id', async (req, res) => {
    res.json({ success: true, data: await audit.getRun(req.params.id as string) });
  });

  router.patch('/runs/:id/findings/:findingId', async (req, res) => {
    const body = parseOrThrow(reviewBodySchema, req.body ?? {});
    const run = await audit.reviewFinding(req.params.id as string, req.params.findingId as string, body);
    res.json({ success: true, data: run });
  });

  return router;
}
