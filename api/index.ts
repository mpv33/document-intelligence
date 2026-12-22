import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import { createApp } from '../apps/api/dist/app.js';
import { apiConfig } from '../apps/api/dist/config.js';
import { connectMongo } from '../apps/api/dist/db.js';
import { DocumentStore } from '../apps/api/dist/documents/document.store.js';
import { DocumentsService } from '../apps/api/dist/documents/documents.service.js';
import { GridFsFileStorage } from '../apps/api/dist/documents/file.storage.js';

let appPromise: Promise<Express> | undefined;

async function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = (async () => {
      const mongo = await connectMongo(apiConfig.mongoUri);
      const store = new DocumentStore(mongo.db);
      await store.ensureIndexes();
      const files = new GridFsFileStorage(mongo.db);
      const documents = new DocumentsService(store, files);
      return createApp(documents);
    })();
  }
  return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const app = await getApp();
  app(req as never, res as never);
}
