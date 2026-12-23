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

  /** Maximum upload size in bytes (5 MB). */
  maxSizeBytes: DEFAULT_ENGINE_CONFIG.maxSizeBytes,

  /** Enable Tesseract OCR for scanned pages and images. */
  ocrEnabled: true,

  /** Logger verbosity: 'debug' | 'info' | 'warn' | 'error' | 'silent'. */
  logLevel: 'info' as const,

  /** How often the local background worker checks for due jobs (ms). */
  workerPollMs: 500,

  /** Attempts per processing job before it is marked failed. */
  jobMaxAttempts: 3,

  /** Base delay for exponential retry backoff: 1 s, 2 s, 4 s… (ms). */
  jobRetryBaseMs: 1000,

  /** A running job is locked this long; after that another worker may take it over (ms). */
  jobLeaseMs: 120_000,

  /** Optional OpenAI API key (from `.env`); falls back to deterministic mock provider when unset. */
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',

  /** Default OpenAI model used by Milestone 3 Generative AI Engine. */
  aiModel: 'gpt-4o-mini',

  /** Retries on transient provider errors or schema validation failures. */
  aiMaxRetries: 2,
};
