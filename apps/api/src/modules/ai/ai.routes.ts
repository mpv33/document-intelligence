import { Router } from 'express';
import { extractionFieldSchemaInput } from 'ai-engine';
import { z } from 'zod';
import { parseOrThrow } from '../../core/validation';
import type { AiService } from './ai.service';

const classifyBodySchema = z.object({
  candidateLabels: z.array(z.string().min(1)).max(30).optional(),
  model: z.string().min(1).optional(),
});

const extractBodySchema = z.object({
  schema: z.array(extractionFieldSchemaInput).min(1).max(50),
  model: z.string().min(1).optional(),
});

const summarizeBodySchema = z.object({
  focus: z.string().max(500).optional(),
  model: z.string().min(1).optional(),
});

const qaBodySchema = z.object({
  question: z.string().trim().min(1).max(1000),
  model: z.string().min(1).optional(),
});

const analyzeBodySchema = z.object({
  instructions: z.string().max(1000).optional(),
  model: z.string().min(1).optional(),
});

const compareBodySchema = z.object({
  documentIds: z.array(z.string().min(1)).min(2).max(5),
  focus: z.string().max(500).optional(),
  model: z.string().min(1).optional(),
});

const listExecutionsQuerySchema = z.object({
  documentId: z.string().min(1).optional(),
  operation: z.enum(['classify', 'extract', 'summarize', 'qa', 'compare', 'analyze', 'field_interpret', 'field_answer', 'audit_plan', 'audit_evaluate']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function createAiRouter(ai: AiService): Router {
  const router = Router();

  router.get('/executions', async (req, res) => {
    const query = parseOrThrow(listExecutionsQuerySchema, req.query);
    const { items, total } = await ai.listExecutions(query);
    res.setHeader('X-Total-Count', String(total));
    res.json({ success: true, data: items });
  });

  router.post('/documents/:id/classify', async (req, res) => {
    const body = parseOrThrow(classifyBodySchema, req.body ?? {});
    const result = await ai.classify(req.params.id as string, body);
    res.json({ success: true, data: result });
  });

  router.post('/documents/:id/extract', async (req, res) => {
    const body = parseOrThrow(extractBodySchema, req.body ?? {});
    const result = await ai.extract(req.params.id as string, body.schema, { model: body.model });
    res.json({ success: true, data: result });
  });

  router.post('/documents/:id/summarize', async (req, res) => {
    const body = parseOrThrow(summarizeBodySchema, req.body ?? {});
    const result = await ai.summarize(req.params.id as string, body);
    res.json({ success: true, data: result });
  });

  router.post('/documents/:id/qa', async (req, res) => {
    const body = parseOrThrow(qaBodySchema, req.body ?? {});
    const result = await ai.qa(req.params.id as string, body.question, { model: body.model });
    res.json({ success: true, data: result });
  });

  router.post('/documents/:id/analyze', async (req, res) => {
    const body = parseOrThrow(analyzeBodySchema, req.body ?? {});
    const result = await ai.analyze(req.params.id as string, body);
    res.json({ success: true, data: result });
  });

  router.post('/compare', async (req, res) => {
    const body = parseOrThrow(compareBodySchema, req.body ?? {});
    const result = await ai.compare(body.documentIds, { focus: body.focus, model: body.model });
    res.json({ success: true, data: result });
  });

  return router;
}
