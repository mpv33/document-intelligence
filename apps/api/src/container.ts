import type { IntelligenceServices, PlatformServices } from './app';
import { apiConfig } from './config';
import { connectMongo, type Mongo } from './core/database';
import { EventBus } from './core/event-bus';
import { FixedWindowRateLimiter } from './middleware/rate-limiter';
import { MongoAccountRepository } from './modules/accounts/account.mongo-repository';
import { AccountService } from './modules/accounts/account.service';
import { MongoAgentRunRepository } from './modules/agents/agent.mongo-repository';
import { AgentService } from './modules/agents/agent.service';
import { AiExecutionStore } from './modules/ai/ai-execution.mongo-repository';
import { AiService } from './modules/ai/ai.service';
import { AiAuditRunStore } from './modules/ai-audits/ai-audit.mongo-repository';
import { AiAuditService } from './modules/ai-audits/ai-audit.service';
import { AuditConfigStore, AuditRunStore } from './modules/audit/audit.mongo-repository';
import { AuditService } from './modules/audit/audit.service';
import { MongoApiKeyRepository } from './modules/developer/api-key.mongo-repository';
import { ApiKeyService } from './modules/developer/api-key.service';
import { DocumentStore } from './modules/documents/document.mongo-repository';
import { DocumentsService } from './modules/documents/documents.service';
import { GridFsFileStorage } from './modules/documents/file.storage';
import { FieldRunStore } from './modules/fields/field-run.mongo-repository';
import { FieldsService } from './modules/fields/fields.service';
import { JobStore } from './modules/jobs/job.mongo-repository';
import { SavedPromptStore } from './modules/saved-prompts/saved-prompt.mongo-repository';
import { MongoWebhookRepository } from './modules/webhooks/webhook.mongo-repository';
import { WebhookService } from './modules/webhooks/webhook.service';

export interface Container {
  mongo: Mongo;
  documents: DocumentsService;
  ai: AiService;
  audit: AuditService;
  agents: AgentService;
  platform: PlatformServices;
  intelligence: IntelligenceServices;
  close(): Promise<void>;
}

/** Composition root: connects MongoDB, ensures indexes, and wires every service. */
export async function createContainer(): Promise<Container> {
  const mongo = await connectMongo(apiConfig.mongoUri);
  const db = mongo.db;

  const documentRepo = new DocumentStore(db);
  const jobRepo = new JobStore(db);
  const aiExecutionRepo = new AiExecutionStore(db);
  const auditConfigRepo = new AuditConfigStore(db);
  const auditRunRepo = new AuditRunStore(db);
  const agentRunRepo = new MongoAgentRunRepository(db);
  const apiKeyRepo = new MongoApiKeyRepository(db);
  const webhookRepo = new MongoWebhookRepository(db);
  const accountRepo = new MongoAccountRepository(db);
  const fieldRunRepo = new FieldRunStore(db);
  const aiAuditRunRepo = new AiAuditRunStore(db);
  const savedPromptRepo = new SavedPromptStore(db);

  await Promise.all([
    documentRepo.ensureIndexes(),
    jobRepo.ensureIndexes(),
    aiExecutionRepo.ensureIndexes(),
    auditConfigRepo.ensureIndexes(),
    auditRunRepo.ensureIndexes(),
    agentRunRepo.ensureIndexes(),
    apiKeyRepo.ensureIndexes(),
    webhookRepo.ensureIndexes(),
    accountRepo.ensureIndexes(),
    fieldRunRepo.ensureIndexes(),
    aiAuditRunRepo.ensureIndexes(),
    savedPromptRepo.ensureIndexes(),
  ]);

  // Events flow one way: services publish to the bus, the bus feeds webhook delivery.
  const bus = new EventBus();
  const webhooks = new WebhookService(webhookRepo, {
    maxAttempts: apiConfig.webhookMaxAttempts,
    retryBaseMs: apiConfig.webhookRetryBaseMs,
    timeoutMs: apiConfig.webhookTimeoutMs,
    allowPrivateNetworks: apiConfig.webhookAllowPrivateNetworks,
  });
  bus.subscribe((event) => webhooks.handleEvent(event));

  const documents = new DocumentsService(documentRepo, new GridFsFileStorage(db), jobRepo, { events: bus });
  const ai = new AiService(documents, aiExecutionRepo);
  const audit = new AuditService(documents, ai, auditConfigRepo, auditRunRepo, bus);
  const agents = new AgentService(agentRunRepo, documents, ai, audit, bus);
  const intelligence: IntelligenceServices = {
    fields: new FieldsService(documents, ai, fieldRunRepo),
    aiAudits: new AiAuditService(documents, ai, aiAuditRunRepo),
    savedPrompts: savedPromptRepo,
  };

  const platform: PlatformServices = {
    keys: new ApiKeyService(apiKeyRepo),
    webhooks,
    accounts: new AccountService(accountRepo, apiConfig.jwtSecret),
    limiter: new FixedWindowRateLimiter(apiConfig.rateLimitPerMinute),
    authEnabled: apiConfig.authEnabled,
    adminToken: apiConfig.platformSuperAdminKey,
  };

  return {
    mongo,
    documents,
    ai,
    audit,
    agents,
    platform,
    intelligence,
    async close() {
      await documents.close();
      await webhooks.drain();
      await mongo.client.close();
    },
  };
}
