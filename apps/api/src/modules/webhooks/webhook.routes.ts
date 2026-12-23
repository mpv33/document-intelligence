import { Router } from 'express';
import { PLATFORM_EVENT_TYPES } from 'shared-types';
import { z } from 'zod';
import { HttpError } from '../../core/http-error';
import type { WebhookService } from './webhook.service';

const createEndpointSchema = z.object({
  url: z.string().min(1).max(2048),
  events: z.array(z.enum([...PLATFORM_EVENT_TYPES, '*'])).max(20).optional(),
});

export function createWebhooksRouter(webhooks: WebhookService): Router {
  const router = Router();

  router.get('/webhooks/events', (_req, res) => {
    res.json({ success: true, data: { events: PLATFORM_EVENT_TYPES } });
  });

  router.get('/webhooks', async (req, res) => {
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    res.json({ success: true, data: await webhooks.listEndpoints(orgId) });
  });

  router.post('/webhooks', async (req, res) => {
    const parsed = createEndpointSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'INVALID_WEBHOOK_REQUEST', 'Invalid webhook endpoint payload.', parsed.error.flatten());
    }
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    const created = await webhooks.createEndpoint(parsed.data, orgId);
    res.status(201).json({ success: true, data: created });
  });

  router.delete('/webhooks/:id', async (req, res) => {
    await webhooks.deleteEndpoint(req.params.id ?? '');
    res.json({ success: true, data: { id: req.params.id, deleted: true } });
  });

  router.post('/webhooks/:id/test', async (req, res) => {
    const delivery = await webhooks.sendTest(req.params.id ?? '');
    res.json({ success: true, data: delivery });
  });

  router.get('/webhooks/:id/deliveries', async (req, res) => {
    const limit = Number(req.query.limit ?? 50);
    res.json({ success: true, data: await webhooks.listDeliveries(req.params.id ?? '', limit) });
  });

  return router;
}
