import { DEFAULT_ENGINE_CONFIG } from 'shared-types';

/**
 * Backend configuration.
 * Only `MONGO_URI` (the secret) is read from `.env` (plus `PORT` when injected by a host).
 * All other settings live here.
 */
export const apiConfig = {
  /** MongoDB connection string (from `.env`). */
  mongoUri: process.env.MONGO_URI ?? process.env.DATABASE_URL ?? '',

  /** HTTP port (uses host `PORT` when set, otherwise 3001). */
  port: Number(process.env.PORT ?? 3001),

  /** Allowed browser origins for CORS ('*' allows all for now; restrict in production). */
  corsOrigin: '*',

  /** Maximum upload size in bytes (25 MB). */
  maxSizeBytes: DEFAULT_ENGINE_CONFIG.maxSizeBytes,

  /** Enable Tesseract OCR for scanned pages and images. */
  ocrEnabled: true,

  /** Logger verbosity: 'debug' | 'info' | 'warn' | 'error' | 'silent'. */
  logLevel: 'info' as const,
};
