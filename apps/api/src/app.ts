import cors from 'cors';
import express, { type ErrorRequestHandler, type Express } from 'express';
import multer from 'multer';
import { createAiRouter } from './ai/ai.routes';
import type { AiService } from './ai/ai.service';
import { createAuditRouter } from './audit/audit.routes';
import type { AuditService } from './audit/audit.service';
import { apiConfig } from './config';
import { createDocumentsRouter } from './documents/documents.routes';
import type { DocumentsService } from './documents/documents.service';
import { HttpError } from './http';
import { createJobsRouter } from './jobs/jobs.routes';
import { logger } from './logger';
import { openApiSpec, swaggerUiHtml } from './openapi';

const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    logger.warn('upload_rejected', { path: req.originalUrl, code: error.code });
    res.status(tooLarge ? 413 : 400).json({
      success: false,
      error: {
        code: tooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR',
        message: tooLarge
          ? `File exceeds the ${apiConfig.maxSizeBytes}-byte size limit.`
          : error.message,
      },
    });
    return;
  }

  logger.error('unhandled_error', { method: req.method, path: req.originalUrl, error });
  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' },
  });
};

export function createApp(documents: DocumentsService, ai?: AiService, audit?: AuditService): Express {
  const app = express();

  app.use(cors({ origin: apiConfig.corsOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      logger.info('http_request', {
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    });
    next();
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        milestone: 'configurable-audit-engine',
        maxSizeBytes: apiConfig.maxSizeBytes,
        ...(ai ? { ai: ai.info } : {}),
      },
    });
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  app.get('/api/v1/docs', (_req, res) => {
    res.type('html').send(swaggerUiHtml);
  });

  app.use('/api/v1/documents', createDocumentsRouter(documents));
  app.use('/api/v1/jobs', createJobsRouter(documents));
  if (ai) {
    app.use('/api/v1/ai', createAiRouter(ai));
  }
  if (audit) {
    app.use('/api/v1/audit', createAuditRouter(audit));
  }

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found.' },
    });
  });

  app.use(errorHandler);
  return app;
}
