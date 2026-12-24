import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { ApiKeyScope, OrgRole } from 'shared-types';
import { apiConfig } from '../config';
import { HttpError } from '../core/http-error';
import { logger } from '../core/logger';
import type { AccountService } from '../modules/accounts/account.service';
import { parseCookies, readSessionToken, SESSION_COOKIE_NAME } from '../modules/accounts/auth.crypto';
import type { ApiKeyService } from '../modules/developer/api-key.service';
import type { FixedWindowRateLimiter } from './rate-limiter';

/** Identity attached to a request once it passes the platform gate. */
export interface PlatformPrincipal {
  kind: 'api_key' | 'admin_token' | 'user' | 'anonymous';
  keyId?: string;
  userId?: string;
  orgId?: string;
  orgRole?: OrgRole;
  scopes: ApiKeyScope[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      principal?: PlatformPrincipal;
    }
  }
}

/** Paths that never require a key: liveness, the OpenAPI spec, docs, and login/signup. */
const PUBLIC_PATHS = new Set([
  '/health',
  '/openapi.json',
  '/docs',
  '/auth/signup',
  '/auth/login',
  '/auth/admin/login',
  '/auth/logout',
]);

/** Public credential endpoints are still rate limited per client IP to slow down guessing. */
const CREDENTIAL_PATHS = new Set(['/auth/signup', '/auth/login', '/auth/admin/login']);

/** Endpoints that set or clear the session cookie. */
const COOKIE_ISSUING_PATHS = new Set([...CREDENTIAL_PATHS, '/auth/logout']);

export interface PlatformAuthOptions {
  keys: ApiKeyService;
  accounts?: AccountService;
  authEnabled: boolean;
  adminToken: string;
  limiter: FixedWindowRateLimiter;
}

function readBearer(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return undefined;
}

/** API key from `X-API-Key` or a Bearer token starting with `dik_`. */
function readKey(req: Request): string | undefined {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const bearer = readBearer(req);
  if (bearer && bearer.startsWith('dik_')) return bearer;
  return undefined;
}

/** Admin token from `X-Admin-Token`, or a Bearer token when no key header is sent. */
function readAdminCandidate(req: Request): string | undefined {
  const header = req.headers['x-admin-token'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  return readBearer(req);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Origin of the browser page that sent the request, from `Origin` or else `Referer`. */
function requestOrigin(req: Request): string | undefined {
  const origin = req.get('origin');
  if (origin && origin !== 'null') return origin;
  const referer = req.get('referer');
  if (!referer) return origin ?? undefined;
  try {
    return new URL(referer).origin;
  } catch {
    return 'invalid';
  }
}

/**
 * CSRF check for cookie-based sessions. Browsers attach `di_session` automatically, so a state-changing request
 * that relies on it (or that sets it: sign-in, sign-up, logout) must come from this API's own origin or a
 * trusted web origin. Requests with no Origin/Referer are non-browser clients and cannot ride a victim's cookie.
 */
function failsCsrfCheck(req: Request): boolean {
  if (SAFE_METHODS.has(req.method)) return false;
  const usesCookie = Boolean(parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME]);
  if (!usesCookie && !COOKIE_ISSUING_PATHS.has(req.path)) return false;
  const origin = requestOrigin(req);
  if (origin === undefined) return false;
  const host = req.get('host');
  try {
    if (host && new URL(origin).host === host) return false;
  } catch {
    return true;
  }
  return !apiConfig.trustedWebOrigins.includes(origin);
}

function matchesAdminToken(candidate: string | undefined, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function requiredScope(req: Request): ApiKeyScope {
  if (req.path.startsWith('/developer') || req.path.startsWith('/admin')) return 'admin';
  // The MCP endpoint only opens a session. Each tool call is a real API request and is scope-checked there.
  if (req.path === '/mcp') return 'read';
  // A GET, but a cache miss starts a paid model call.
  if (/^\/documents\/[^/]+\/suggestions\/?$/.test(req.path)) return 'write';
  return req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
}

/**
 * Gate for every /api/v1 route (mount with `app.use('/api/v1', ...)`).
 * - Rate limits each identity (API key, user, or client IP when anonymous).
 * - Verifies Super Admin token, user session JWT, or API key.
 * - `/admin/*` strictly requires the platform super admin key (`PLATFORM_SUPER_ADMIN_KEY`).
 * - `/developer/*` requires a signed-in user, the platform super admin key, or an `admin`-scoped API key.
 * - Records per-key usage for metering.
 */
export function createPlatformAuth(options: PlatformAuthOptions) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (failsCsrfCheck(req)) {
      logger.warn('csrf_origin_rejected', { path: req.path, origin: req.get('origin') ?? req.get('referer') });
      return next(new HttpError(403, 'CSRF_ORIGIN_REJECTED', 'This request came from a site that is not allowed to use your session.'));
    }

    if (PUBLIC_PATHS.has(req.path)) {
      if (CREDENTIAL_PATHS.has(req.path)) {
        const limit = options.limiter.hit(`auth:${req.ip ?? 'unknown'}`);
        if (!limit.allowed) {
          res.setHeader('Retry-After', String(limit.retryAfterSeconds));
          return next(new HttpError(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again shortly.'));
        }
      }
      return next();
    }

    try {
      const presentedKey = readKey(req);
      const isAdminPath = req.path.startsWith('/admin');
      const isDeveloperPath = req.path.startsWith('/developer');
      const isAuthMe = req.path === '/auth/me';
      const scope = requiredScope(req);
      let principal: PlatformPrincipal = { kind: 'anonymous', scopes: [] };
      let invalidKey = false;

      if (matchesAdminToken(readAdminCandidate(req), options.adminToken)) {
        principal = { kind: 'admin_token', scopes: ['read', 'write', 'admin'] };
      } else if (presentedKey) {
        const key = await options.keys.authenticate(presentedKey);
        if (key) {
          principal = { kind: 'api_key', keyId: key.id, orgId: key.orgId, scopes: key.scopes };
          void options.keys.touch(key.id).catch((error: unknown) => logger.warn('api_key_touch_failed', { error }));
        } else {
          invalidKey = true;
        }
      } else if (options.accounts) {
        const jwt = readSessionToken(req.headers);
        if (jwt && options.adminToken && (await options.accounts.isSuperAdminToken(jwt))) {
          principal = { kind: 'admin_token', scopes: ['read', 'write', 'admin'] };
        } else if (jwt) {
          const auth = await options.accounts.authenticateToken(jwt);
          if (auth) {
            principal = {
              kind: 'user',
              userId: auth.user.id,
              orgId: auth.orgId,
              orgRole: auth.role,
              scopes: ['read', 'write', 'admin'],
            };
          }
        }
      }

      const identity = principal.keyId ?? (principal.userId ? `usr:${principal.userId}` : `ip:${req.ip ?? 'unknown'}`);
      const limit = options.limiter.hit(identity);
      res.setHeader('X-RateLimit-Limit', String(limit.limit));
      res.setHeader('X-RateLimit-Remaining', String(limit.remaining));
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSeconds));
        throw new HttpError(429, 'RATE_LIMITED', 'Too many requests. Slow down and retry after the Retry-After delay.');
      }

      if (invalidKey) {
        throw new HttpError(401, 'INVALID_API_KEY', 'The API key is missing, invalid, or revoked.');
      }

      if (isAdminPath) {
        if (!options.adminToken) {
          throw new HttpError(503, 'ADMIN_DISABLED', 'Platform super admin is disabled. Set PLATFORM_SUPER_ADMIN_KEY in apps/api/.env to enable it.');
        }
        if (principal.kind !== 'admin_token') {
          throw new HttpError(401, 'SUPER_ADMIN_REQUIRED', 'Send the platform super admin token in X-Admin-Token.');
        }
      } else if (isDeveloperPath) {
        if (principal.kind === 'anonymous') {
          throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to your developer account or send X-Admin-Token.');
        }
      } else if (!isAuthMe && options.authEnabled && principal.kind === 'anonymous') {
        throw new HttpError(401, 'API_KEY_REQUIRED', 'Sign in or send an API key in Authorization: Bearer or X-API-Key.');
      }

      if (principal.kind !== 'anonymous' && !principal.scopes.includes(scope) && !principal.scopes.includes('admin')) {
        throw new HttpError(403, 'INSUFFICIENT_SCOPE', `This key needs the "${scope}" scope for this request.`);
      }

      req.principal = principal;
      res.on('finish', () => {
        if (principal.kind === 'api_key' && principal.keyId) {
          void options.keys
            .recordRequest(principal.keyId, scope === 'read' ? 'read' : 'write', res.statusCode >= 400)
            .catch((error: unknown) => logger.warn('api_key_usage_failed', { error }));
        }
      });
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
