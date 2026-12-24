import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from '../apps/api/dist/app.js';
import { createContainer } from '../apps/api/dist/container.js';

let appPromise: Promise<Express> | undefined;

async function getApp(): Promise<Express> {
  if (!appPromise) {
    // Webhook retries use timers, which need a long-lived process. Serverless deployments deliver the first attempt only.
    appPromise = createContainer().then((c) => createApp(c.documents, c.ai, c.audit, c.agents, c.platform, c.intelligence));
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApp();
  app(req as never, res as never);
}
