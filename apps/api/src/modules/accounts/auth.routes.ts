import { timingSafeEqual } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { HttpError } from '../../core/http-error';
import { logger } from '../../core/logger';
import { parseOrThrow } from '../../core/validation';
import { SUPER_ADMIN_TTL_SECONDS, USER_SESSION_TTL_SECONDS, type AccountService } from './account.service';
import { readSessionToken, SESSION_COOKIE_NAME } from './auth.crypto';

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(80),
  orgName: z.string().trim().min(1).max(80).optional(),
  inviteToken: z.string().trim().min(1).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['org_admin', 'developer']).default('developer'),
});

const switchOrgSchema = z.object({
  orgId: z.string().min(1),
});

const adminLoginSchema = z.object({
  key: z.string().min(1).max(512),
});

/**
 * HttpOnly keeps the token away from page scripts. SameSite=Strict stops browsers from sending it on any
 * cross-site request (the CSRF defense, alongside the Origin check in the auth gate). Secure is on in production.
 */
const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
} as const;

function setSessionCookie(res: Response, token: string, ttlSeconds = USER_SESSION_TTL_SECONDS): void {
  res.cookie(SESSION_COOKIE_NAME, token, { ...SESSION_COOKIE_OPTIONS, maxAge: ttlSeconds * 1000 });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS);
}

function keysMatch(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createAuthRouter(accounts: AccountService, options: { adminToken?: string } = {}): Router {
  const router = Router();

  router.post('/auth/admin/login', (req, res, next) => {
    try {
      if (!options.adminToken) {
        throw new HttpError(503, 'ADMIN_DISABLED', 'Operator sign-in is not enabled on this server.');
      }
      const body = parseOrThrow(adminLoginSchema, req.body);
      if (!keysMatch(body.key.trim(), options.adminToken)) {
        logger.warn('super_admin_login_failed', { ip: req.ip });
        throw new HttpError(401, 'INVALID_ADMIN_KEY', 'That administrator key is not valid.');
      }
      setSessionCookie(res, accounts.issueSuperAdminToken(), SUPER_ADMIN_TTL_SECONDS);
      logger.info('super_admin_login', { ip: req.ip });
      res.json({ success: true, data: { session: accounts.superAdminSession() } });
    } catch (error) {
      next(error);
    }
  });

  router.post('/auth/signup', async (req, res, next) => {
    try {
      const body = parseOrThrow(signupSchema, req.body);
      const { session, token } = await accounts.signup(body);
      setSessionCookie(res, token);
      res.status(201).json({ success: true, data: { session, token } });
    } catch (error) {
      next(error);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const body = parseOrThrow(loginSchema, req.body);
      const { session, token } = await accounts.login(body);
      setSessionCookie(res, token);
      res.json({ success: true, data: { session, token } });
    } catch (error) {
      next(error);
    }
  });

  router.post('/auth/logout', async (req, res, next) => {
    try {
      const token = readSessionToken(req.headers);
      if (token) await accounts.revokeToken(token);
      clearSessionCookie(res);
      res.json({ success: true, data: { loggedOut: true } });
    } catch (error) {
      next(error);
    }
  });

  router.get('/auth/me', async (req, res, next) => {
    try {
      const principal = req.principal;
      if (principal?.kind === 'admin_token') {
        res.json({ success: true, data: { authenticated: true, session: accounts.superAdminSession() } });
        return;
      }
      if (!principal || principal.kind !== 'user' || !principal.userId || !principal.orgId) {
        res.json({ success: true, data: { authenticated: false, session: null } });
        return;
      }
      const session = await accounts.getSession(principal.userId, principal.orgId);
      res.json({ success: true, data: { authenticated: true, session } });
    } catch (error) {
      next(error);
    }
  });

  router.post('/auth/switch-org', async (req, res, next) => {
    try {
      const principal = req.principal;
      if (!principal || principal.kind !== 'user' || !principal.userId) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in first.');
      }
      const body = parseOrThrow(switchOrgSchema, req.body);
      const { session, token } = await accounts.switchOrg(principal.userId, body.orgId);
      const previous = readSessionToken(req.headers);
      if (previous) await accounts.revokeToken(previous);
      setSessionCookie(res, token);
      res.json({ success: true, data: { session, token } });
    } catch (error) {
      next(error);
    }
  });

  router.get('/orgs/current/members', async (req, res, next) => {
    try {
      const principal = req.principal;
      if (!principal || principal.kind !== 'user' || !principal.orgId) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to view organization members.');
      }
      const data = await accounts.listMembers(principal.orgId);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  });

  router.post('/orgs/current/invites', async (req, res, next) => {
    try {
      const principal = req.principal;
      if (!principal || principal.kind !== 'user' || !principal.orgId || !principal.userId) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in first.');
      }
      if (principal.orgRole !== 'org_admin') {
        throw new HttpError(403, 'ORG_ADMIN_REQUIRED', 'Only organization admins can invite team members.');
      }
      const body = parseOrThrow(inviteSchema, req.body);
      const result = await accounts.inviteMember(principal.orgId, principal.userId, body);
      res.status(201).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/orgs/current/members/:userId', async (req, res, next) => {
    try {
      const principal = req.principal;
      if (!principal || principal.kind !== 'user' || !principal.orgId || !principal.userId) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in first.');
      }
      if (principal.orgRole !== 'org_admin') {
        throw new HttpError(403, 'ORG_ADMIN_REQUIRED', 'Only organization admins can remove members.');
      }
      await accounts.removeMember(principal.orgId, principal.userId, req.params.userId!);
      res.json({ success: true, data: { removed: true } });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
