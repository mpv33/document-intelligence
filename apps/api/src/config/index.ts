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

  /**
   * Web app origins allowed to make cookie-authenticated writes (CSRF check). The API's own origin is
   * always allowed, so a same-domain deploy needs nothing here. Add your web origin if it is hosted separately.
   */
  trustedWebOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173'] as string[],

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

  /** Most tokens the model may generate in one call. */
  aiMaxOutputTokens: 4_096,

  /**
   * Model calls each organization may start per UTC day (custom fields and AI audit cost 2, suggestions 1;
   * retries are free). 0 disables the quota. The platform super admin token is not limited.
   */
  aiDailyCallLimitPerOrg: 300,

  /**
   * When true, every /api/v1 route except health and docs requires a valid API key with the
   * right scope. Off by default so the built-in workspace keeps working without keys.
   */
  authEnabled: true,

  /**
   * Platform super admin key (from `.env`). Grants full access to `/api/v1/admin/*` and key/webhook
   * management. Sent as the `X-Admin-Token` header. Unset disables super admin access.
   */
  platformSuperAdminKey: process.env.PLATFORM_SUPER_ADMIN_KEY ?? '',

  /** Secret for signing user session JWTs, derived from the super admin key so only one secret is needed. */
  jwtSecret: process.env.PLATFORM_SUPER_ADMIN_KEY
    ? `session:${process.env.PLATFORM_SUPER_ADMIN_KEY}`
    : 'di-local-dev-jwt-secret',

  /** Requests allowed per API key, user, or client IP per minute. */
  rateLimitPerMinute: 120,

  /** Webhook delivery attempts before a delivery is marked failed. */
  webhookMaxAttempts: 5,

  /** Base delay for webhook retry backoff (ms). Doubles each attempt. */
  webhookRetryBaseMs: 2000,

  /** Timeout for a single webhook HTTP call (ms). */
  webhookTimeoutMs: 10_000,

  /** Allow loopback and private-network webhook targets. Keep false in production. */
  webhookAllowPrivateNetworks: false,
};
