import { timingSafeEqual } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { HttpError } from '../../core/http-error';
import { logger } from '../../core/logger';
import { parseOrThrow } from '../../core/validation';
import { SUPER_ADMIN_TTL_SECONDS, type AccountService } from './account.service';
import { SESSION_COOKIE_NAME } from './auth.crypto';

const COOKIE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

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

function setSessionCookie(res: Response, token: string, maxAgeMs = COOKIE_MAX_AGE_MS): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: maxAgeMs,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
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
      setSessionCookie(res, accounts.issueSuperAdminToken(), SUPER_ADMIN_TTL_SECONDS * 1000);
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

  router.post('/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ success: true, data: { loggedOut: true } });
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
