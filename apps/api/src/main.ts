import 'dotenv/config';
import { createApp } from './app';
import { apiConfig } from './config';
import { createContainer } from './container';
import { logger } from './core/logger';

async function bootstrap() {
  const container = await createContainer();
  container.documents.startWorker();

  const app = createApp(
    container.documents,
    container.ai,
    container.audit,
    container.agents,
    container.platform,
    container.intelligence,
  );
  const server = app.listen(apiConfig.port, () => {
    logger.info('api_started', {
      port: apiConfig.port,
      url: `http://localhost:${apiConfig.port}/api/v1`,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('api_shutdown', { signal });
    server.close();
    await container.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error: unknown) => {
  logger.error('api_failed_to_start', { error });
  process.exit(1);
});
