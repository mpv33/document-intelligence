import { Router } from 'express';
import { z } from 'zod';
import type { ApiKeyScope } from 'shared-types';
import { HttpError } from '../../core/http-error';
import type { ApiKeyService } from './api-key.service';

const createKeySchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(['read', 'write', 'admin'])).min(1).max(3),
});

/**
 * Developer routes, mounted at `/api/v1`:
 * - `/developer/*` requires the admin token or an `admin`-scoped key (enforced by the auth middleware).
 * - `/me` returns the caller's identity and scopes, so any valid key can check itself.
 */
export function createDeveloperRouter(keys: ApiKeyService): Router {
  const router = Router();

  router.get('/me', (req, res) => {
    const principal = req.principal ?? { kind: 'anonymous' as const, scopes: [] as ApiKeyScope[] };
    res.json({
      success: true,
      data: {
        authenticated: principal.kind !== 'anonymous',
        kind: principal.kind,
        keyId: principal.keyId ?? null,
        scopes: principal.scopes,
      },
    });
  });

  router.get('/developer/keys', async (req, res) => {
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    res.json({ success: true, data: await keys.list(orgId) });
  });

  router.post('/developer/keys', async (req, res) => {
    const parsed = createKeySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'INVALID_KEY_REQUEST', 'Provide a name and at least one scope.', parsed.error.flatten());
    }
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    const created = await keys.create(parsed.data, orgId ? { orgId } : {});
    res.status(201).json({ success: true, data: created });
  });

  router.delete('/developer/keys/:id', async (req, res) => {
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    const record = await keys.revoke(req.params.id ?? '', orgId);
    res.json({ success: true, data: record });
  });

  router.post('/developer/keys/:id/rotate', async (req, res) => {
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    const created = await keys.rotate(req.params.id ?? '', orgId);
    res.status(201).json({ success: true, data: created });
  });

  router.get('/developer/usage', async (req, res) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 30), 1), 90);
    const orgId = req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
    res.json({ success: true, data: await keys.usage(days, orgId) });
  });

  return router;
}
