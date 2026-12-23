import { Router } from 'express';
import type { DocumentRecord, PlatformAdminOverview } from 'shared-types';
import type { AccountService } from '../accounts/account.service';
import type { ApiKeyService } from '../developer/api-key.service';
import type { DocumentsService } from '../documents/documents.service';
import type { WebhookService } from '../webhooks/webhook.service';

const MAX_DOCUMENTS_SCANNED = 5000;
const RECENT_DOCUMENTS = 25;

function latest(a: string | undefined, b: string): string {
  return !a || b > a ? b : a;
}

/**
 * Super-admin routes, mounted at `/api/v1/admin`.
 * Auth middleware guarantees `req.principal.kind === 'admin_token'`.
 */
export function createAdminRouter(deps: {
  accounts: AccountService;
  documents: DocumentsService;
  keys: ApiKeyService;
  webhooks: WebhookService;
}): Router {
  const router = Router();

  router.get('/admin/overview', async (_req, res, next) => {
    try {
      const [orgs, users, memberships, docsResult, allKeys, allWebhooks, allUsage] = await Promise.all([
        deps.accounts.store.listOrgs(),
        deps.accounts.store.listUsers(),
        deps.accounts.store.listAllMemberships(),
        deps.documents.list({ limit: MAX_DOCUMENTS_SCANNED, offset: 0 }),
        deps.keys.list(),
        deps.webhooks.listEndpoints(),
        deps.keys.usage(30),
      ]);

      const docs: DocumentRecord[] = docsResult.items;
      const orgName = new Map(orgs.map((o) => [o.id, o.name]));
      const userById = new Map(users.map((u) => [u.id, u]));
      const keyOrg = new Map(allKeys.map((k) => [k.id, k.orgId]));
      const requestsByOrg = new Map<string, number>();
      for (const u of allUsage) {
        const org = keyOrg.get(u.keyId);
        if (org) requestsByOrg.set(org, (requestsByOrg.get(org) ?? 0) + u.totalRequests);
      }

      const overview: PlatformAdminOverview = {
        totals: {
          organizations: orgs.length,
          users: users.length,
          documents: docsResult.total,
          storageBytes: docs.reduce((sum, d) => sum + d.sizeBytes, 0),
          apiKeys: allKeys.length,
          webhooks: allWebhooks.length,
          requests: allUsage.reduce((sum, u) => sum + u.totalRequests, 0),
        },
        organizations: orgs.map((o) => {
          const orgDocs = docs.filter((d) => d.orgId === o.id);
          const lastActivityAt = orgDocs.reduce<string | undefined>((acc, d) => latest(acc, d.updatedAt), undefined);
          return {
            id: o.id,
            name: o.name,
            slug: o.slug,
            createdAt: o.createdAt,
            memberCount: memberships.filter((m) => m.orgId === o.id).length,
            documentCount: orgDocs.length,
            storageBytes: orgDocs.reduce((sum, d) => sum + d.sizeBytes, 0),
            keyCount: allKeys.filter((k) => k.orgId === o.id && !k.revokedAt).length,
            webhookCount: allWebhooks.filter((w) => w.orgId === o.id).length,
            requests: requestsByOrg.get(o.id) ?? 0,
            ...(lastActivityAt ? { lastActivityAt } : {}),
            members: memberships
              .filter((m) => m.orgId === o.id)
              .flatMap((m) => {
                const u = userById.get(m.userId);
                return u ? [{ userId: u.id, name: u.name, email: u.email, role: m.role }] : [];
              }),
          };
        }),
        users: users.map((u) => {
          const userDocs = docs.filter((d) => d.uploadedBy === u.id);
          const lastUploadAt = userDocs.reduce<string | undefined>((acc, d) => latest(acc, d.createdAt), undefined);
          const userOrgs = memberships
            .filter((m) => m.userId === u.id)
            .map((m) => ({ orgId: m.orgId, orgName: orgName.get(m.orgId) ?? m.orgId, role: m.role }));
          return {
            id: u.id,
            email: u.email,
            name: u.name,
            createdAt: u.createdAt,
            orgCount: userOrgs.length,
            orgs: userOrgs,
            documentCount: userDocs.length,
            ...(lastUploadAt ? { lastUploadAt } : {}),
          };
        }),
        recentDocuments: [...docs]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, RECENT_DOCUMENTS)
          .map((d) => {
            const uploader = d.uploadedBy ? userById.get(d.uploadedBy) : undefined;
            const owner = d.orgId ? orgName.get(d.orgId) : undefined;
            return {
              id: d.id,
              filename: d.filename,
              status: d.status,
              sizeBytes: d.sizeBytes,
              createdAt: d.createdAt,
              ...(d.orgId ? { orgId: d.orgId } : {}),
              ...(owner ? { orgName: owner } : {}),
              ...(d.uploadedBy ? { uploadedBy: d.uploadedBy } : {}),
              ...(uploader ? { uploadedByName: uploader.name } : {}),
            };
          }),
      };

      res.json({ success: true, data: overview });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
