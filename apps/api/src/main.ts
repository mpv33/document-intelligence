import 'dotenv/config';
import { AiExecutionStore } from './ai/ai-execution.store';
import { AiService } from './ai/ai.service';
import { createApp } from './app';
import { AuditConfigStore, AuditRunStore } from './audit/audit.store';
import { AuditService } from './audit/audit.service';
import { apiConfig } from './config';
import { connectMongo } from './db';
import { DocumentStore } from './documents/document.store';
import { GridFsFileStorage } from './documents/file.storage';
import { DocumentsService } from './documents/documents.service';
import { JobStore } from './jobs/job.store';
import { logger } from './logger';

async function bootstrap() {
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
  documents.startWorker();
  const ai = new AiService(documents, aiExecutions);
  const audit = new AuditService(documents, ai, auditConfigs, auditRuns);
  const app = createApp(documents, ai, audit);

  const server = app.listen(apiConfig.port, () => {
    logger.info('api_started', {
      port: apiConfig.port,
      url: `http://localhost:${apiConfig.port}/api/v1`,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('api_shutdown', { signal });
    server.close();
    await documents.close();
    await mongo.client.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error: unknown) => {
  logger.error('api_failed_to_start', { error });
  process.exit(1);
});
