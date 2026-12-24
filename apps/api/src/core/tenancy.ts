import type { Request } from 'express';

/**
 * The organization a request is scoped to. The platform super admin token is
 * unscoped (undefined); every other caller only sees its own organization.
 */
export function requestOrgId(req: Request): string | undefined {
  return req.principal?.kind === 'admin_token' ? undefined : req.principal?.orgId;
}

export interface Caller {
  orgId?: string;
  userId?: string;
}

export function requestCaller(req: Request): Caller {
  return { orgId: requestOrgId(req), userId: req.principal?.userId };
}
