import 'dotenv/config';
import { createApp } from './app';
import { apiConfig } from './config';
import { connectMongo } from './db';
import { DocumentStore } from './documents/document.store';
import { GridFsFileStorage } from './documents/file.storage';
import { DocumentsService } from './documents/documents.service';
import { logger } from './logger';

async function bootstrap() {
  const mongo = await connectMongo(apiConfig.mongoUri);
  const store = new DocumentStore(mongo.db);
  await store.ensureIndexes();

  const files = new GridFsFileStorage(mongo.db);
  const documents = new DocumentsService(store, files);
  const app = createApp(documents);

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
