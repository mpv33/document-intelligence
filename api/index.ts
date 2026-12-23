import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { AiExecutionStore } from '../apps/api/dist/ai/ai-execution.store.js';
import { AiService } from '../apps/api/dist/ai/ai.service.js';
import { createApp } from '../apps/api/dist/app.js';
import { AuditService } from '../apps/api/dist/audit/audit.service.js';
import { AuditConfigStore, AuditRunStore } from '../apps/api/dist/audit/audit.store.js';
import { apiConfig } from '../apps/api/dist/config.js';
import { connectMongo } from '../apps/api/dist/db.js';
import { DocumentStore } from '../apps/api/dist/documents/document.store.js';
import { DocumentsService } from '../apps/api/dist/documents/documents.service.js';
import { GridFsFileStorage } from '../apps/api/dist/documents/file.storage.js';
import { JobStore } from '../apps/api/dist/jobs/job.store.js';

let appPromise: Promise<Express> | undefined;

async function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = (async () => {
      const mongo = await connectMongo(apiConfig.mongoUri);
      const store = new DocumentStore(mongo.db);
      await store.ensureIndexes();
      const jobs = new JobStore(mongo.db);
      await jobs.ensureIndexes();
      const aiExecutions = new AiExecutionStore(mongo.db);
      await aiExecutions.ensureIndexes();
      const auditConfigs = new AuditConfigStore(mongo.db);
      await auditConfigs.ensureIndexes();
      const auditRuns = new AuditRunStore(mongo.db);
      await auditRuns.ensureIndexes();
      const files = new GridFsFileStorage(mongo.db);
      const documents = new DocumentsService(store, files, jobs);
      const ai = new AiService(documents, aiExecutions);
      const audit = new AuditService(documents, ai, auditConfigs, auditRuns);
      return createApp(documents, ai, audit);
    })();
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApp();
  app(req as never, res as never);
}
