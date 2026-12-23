import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { apiConfig } from '../config';
import { HttpError } from '../core/http-error';
import { logger } from '../core/logger';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found.' },
  });
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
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
