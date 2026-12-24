import cors from 'cors';
import express, { type Express } from 'express';
import { apiConfig } from './config';
import { createPlatformAuth } from './middleware/auth.middleware';
import { errorHandler, notFoundHandler } from './middleware/error-handler.middleware';
import type { FixedWindowRateLimiter } from './middleware/rate-limiter';
import { requestLogger } from './middleware/request-logger.middleware';
import type { AccountService } from './modules/accounts/account.service';
import { createAuthRouter } from './modules/accounts/auth.routes';
import { createAdminRouter } from './modules/admin/admin.routes';
import { createAgentsRouter } from './modules/agents/agent.routes';
import type { AgentService } from './modules/agents/agent.service';
import { createAiAuditRouter } from './modules/ai-audits/ai-audit.routes';
import type { AiAuditService } from './modules/ai-audits/ai-audit.service';
import { createAiRouter } from './modules/ai/ai.routes';
import type { AiService } from './modules/ai/ai.service';
import { createAuditRouter } from './modules/audit/audit.routes';
import type { AuditService } from './modules/audit/audit.service';
import type { ApiKeyService } from './modules/developer/api-key.service';
import { createDeveloperRouter } from './modules/developer/developer.routes';
import { createDocumentsRouter } from './modules/documents/documents.routes';
import { createFieldsRouter } from './modules/fields/fields.routes';
import type { FieldsService } from './modules/fields/fields.service';
import type { DocumentsService } from './modules/documents/documents.service';
import { createJobsRouter } from './modules/jobs/jobs.routes';
import { createMcpHandler } from './modules/mcp/mcp.routes';
import { createSavedPromptsRouter } from './modules/saved-prompts/saved-prompt.routes';
import type { SavedPromptRepository } from './modules/saved-prompts/saved-prompt.repository';
import { createWebhooksRouter } from './modules/webhooks/webhook.routes';
import type { WebhookService } from './modules/webhooks/webhook.service';
import { openApiSpec, swaggerUiHtml } from './openapi';

const API_PREFIX = '/api/v1';

/** Developer-platform services. When passed, the auth gate and developer/webhook routes are mounted. */
export interface PlatformServices {
  keys: ApiKeyService;
  webhooks: WebhookService;
  limiter: FixedWindowRateLimiter;
  accounts?: AccountService;
  authEnabled: boolean;
  adminToken: string;
}

/** Custom fields by prompt, AI audits and saved prompts (BRD v4 sections 3.3-3.5). */
export interface IntelligenceServices {
  fields: FieldsService;
  aiAudits: AiAuditService;
  savedPrompts: SavedPromptRepository;
}

export function createApp(
  documents: DocumentsService,
  ai?: AiService,
  audit?: AuditService,
  agents?: AgentService,
  platform?: PlatformServices,
  intelligence?: IntelligenceServices,
): Express {
  const app = express();

  app.use(cors({ origin: apiConfig.corsOrigin === '*' ? true : apiConfig.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestLogger);

  if (platform) {
    app.use(
      API_PREFIX,
      createPlatformAuth({
        keys: platform.keys,
        accounts: platform.accounts,
        authEnabled: platform.authEnabled,
        adminToken: platform.adminToken,
        limiter: platform.limiter,
      }),
    );
  }

  app.get(`${API_PREFIX}/health`, (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        milestone: 'developer-platform',
        maxSizeBytes: apiConfig.maxSizeBytes,
        ...(ai ? { ai: ai.info } : {}),
      },
    });
  });
  app.get(`${API_PREFIX}/openapi.json`, (_req, res) => {
    res.json(openApiSpec);
  });
  app.get(`${API_PREFIX}/docs`, (_req, res) => {
    res.type('html').send(swaggerUiHtml);
  });

  if (platform) {
    if (platform.accounts) {
      app.use(API_PREFIX, createAuthRouter(platform.accounts, { adminToken: platform.adminToken }));
      app.use(
        API_PREFIX,
        createAdminRouter({
          accounts: platform.accounts,
          documents,
          keys: platform.keys,
          webhooks: platform.webhooks,
        }),
      );
    }
    app.use(API_PREFIX, createDeveloperRouter(platform.keys));
    app.use(API_PREFIX, createWebhooksRouter(platform.webhooks));
    app.all(`${API_PREFIX}/mcp`, createMcpHandler(API_PREFIX));
  }
  if (intelligence) {
    app.use(API_PREFIX, createFieldsRouter(intelligence.fields));
    app.use(API_PREFIX, createAiAuditRouter(intelligence.aiAudits));
    app.use(API_PREFIX, createSavedPromptsRouter(intelligence.savedPrompts));
  }
  app.use(`${API_PREFIX}/documents`, createDocumentsRouter(documents));
  app.use(`${API_PREFIX}/jobs`, createJobsRouter(documents));
  if (ai) app.use(`${API_PREFIX}/ai`, createAiRouter(ai));
  if (audit) app.use(`${API_PREFIX}/audit`, createAuditRouter(audit));
  if (agents) app.use(`${API_PREFIX}/agents`, createAgentsRouter(agents));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
