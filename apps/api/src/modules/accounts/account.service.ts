import { randomBytes, randomUUID } from 'node:crypto';
import type { AuthSession, Organization, OrgInvite, OrgMemberSummary, OrgRole, UserAccount } from 'shared-types';
import { HttpError } from '../../core/http-error';
import type { AccountStore, StoredUser } from './account.repository';
import {
  hashPassword,
  signSessionJwt,
  SUPER_ADMIN_SUBJECT,
  verifyPassword,
  verifySessionJwt,
  type SessionJwtPayload,
} from './auth.crypto';

/** Absolute lifetime of a user session. There is no sliding renewal; users sign in again after this. */
export const USER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
/** Super admin sessions are shorter because they can see every organization. */
export const SUPER_ADMIN_TTL_SECONDS = 60 * 60 * 12;

function toPublicUser(u: StoredUser): UserAccount {
  return { id: u.id, email: u.email, name: u.name, createdAt: u.createdAt };
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  return `${base || 'org'}-${randomBytes(2).toString('hex')}`;
}

export class AccountService {
  constructor(
    readonly store: AccountStore,
    private readonly jwtSecret: string,
  ) {}

  async signup(input: {
    email: string;
    password: string;
    name: string;
    orgName?: string;
    inviteToken?: string;
  }): Promise<{ session: AuthSession; token: string }> {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    if (!email || !email.includes('@')) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');
    if (!name) throw new HttpError(400, 'INVALID_NAME', 'Enter your name.');
    if (input.password.length < 8) {
      throw new HttpError(400, 'WEAK_PASSWORD', 'Password must be at least 8 characters.');
    }

    const existing = await this.store.findUserByEmail(email);
    if (existing) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists. Sign in instead.');
    }

    const now = new Date().toISOString();
    const user: StoredUser = {
      id: `usr_${randomUUID()}`,
      email,
      name,
      passwordHash: hashPassword(input.password),
      createdAt: now,
    };
    await this.store.createUser(user);

    let activeOrg: Organization;
    let activeRole: OrgRole;

    if (input.inviteToken) {
      const invite = await this.store.findInviteByToken(input.inviteToken);
      if (!invite || invite.acceptedAt) {
        throw new HttpError(404, 'INVITE_INVALID', 'This invite link is invalid or has already been used.');
      }
      const org = await this.store.findOrgById(invite.orgId);
      if (!org) throw new HttpError(404, 'ORG_NOT_FOUND', 'Organization not found.');
      await this.store.createMembership({
        id: `mem_${randomUUID()}`,
        orgId: org.id,
        userId: user.id,
        role: invite.role,
        createdAt: now,
      });
      await this.store.markInviteAccepted(invite.id, now);
      activeOrg = org;
      activeRole = invite.role;
    } else {
      const orgTitle = input.orgName?.trim() || `${name}'s Workspace`;
      activeOrg = {
        id: `org_${randomUUID()}`,
        name: orgTitle,
        slug: slugify(orgTitle),
        createdAt: now,
      };
      activeRole = 'org_admin';
      await this.store.createOrg(activeOrg);
      await this.store.createMembership({
        id: `mem_${randomUUID()}`,
        orgId: activeOrg.id,
        userId: user.id,
        role: activeRole,
        createdAt: now,
      });
    }

    const session = await this.buildSession(user, activeOrg.id);
    const token = signSessionJwt({ sub: user.id, orgId: activeOrg.id }, this.jwtSecret, USER_SESSION_TTL_SECONDS);
    return { session, token };
  }

  async login(input: { email: string; password: string }): Promise<{ session: AuthSession; token: string }> {
    const email = input.email.trim().toLowerCase();
    const user = await this.store.findUserByEmail(email);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const memberships = await this.store.listMembershipsByUser(user.id);
    if (memberships.length === 0) {
      throw new HttpError(403, 'NO_ORGANIZATION', 'This account does not belong to any organization.');
    }

    const firstOrgId = memberships[0]!.orgId;
    const session = await this.buildSession(user, firstOrgId);
    const token = signSessionJwt({ sub: user.id, orgId: firstOrgId }, this.jwtSecret, USER_SESSION_TTL_SECONDS);
    return { session, token };
  }

  /** Session token for the platform super admin, issued after the super admin key is verified. */
  issueSuperAdminToken(): string {
    return signSessionJwt({ sub: SUPER_ADMIN_SUBJECT, orgId: '', kind: 'super_admin' }, this.jwtSecret, SUPER_ADMIN_TTL_SECONDS);
  }

  /** Verified, unexpired, and not revoked by logout; otherwise null. */
  private async activeSession(token: string): Promise<SessionJwtPayload | null> {
    const payload = verifySessionJwt(token, this.jwtSecret);
    if (!payload) return null;
    return (await this.store.isSessionRevoked(payload.jti)) ? null : payload;
  }

  async isSuperAdminToken(token: string): Promise<boolean> {
    const payload = await this.activeSession(token);
    return payload?.kind === 'super_admin' && payload.sub === SUPER_ADMIN_SUBJECT;
  }

  /** Revokes a session token so it stops working immediately, even if a copy was kept. Invalid tokens are ignored. */
  async revokeToken(token: string): Promise<void> {
    const payload = verifySessionJwt(token, this.jwtSecret);
    if (!payload) return;
    await this.store.revokeSession(payload.jti, new Date(payload.exp * 1000));
  }

  superAdminSession(): AuthSession {
    const epoch = new Date(0).toISOString();
    return {
      user: { id: SUPER_ADMIN_SUBJECT, email: '', name: 'Platform Super Admin', createdAt: epoch },
      org: { id: 'platform', name: 'All organizations', slug: 'platform', createdAt: epoch },
      role: 'org_admin',
      orgs: [],
      isSuperAdmin: true,
    };
  }

  async authenticateToken(token: string): Promise<{ user: UserAccount; orgId: string; role: OrgRole } | null> {
    const payload = await this.activeSession(token);
    if (!payload || payload.kind === 'super_admin') return null;
    const user = await this.store.findUserById(payload.sub);
    if (!user) return null;
    const membership = await this.store.findMembership(payload.orgId, user.id);
    if (!membership) return null;
    return { user: toPublicUser(user), orgId: membership.orgId, role: membership.role };
  }

  async getSession(userId: string, activeOrgId: string): Promise<AuthSession> {
    const user = await this.store.findUserById(userId);
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Session expired. Sign in again.');
    return this.buildSession(user, activeOrgId);
  }

  async switchOrg(userId: string, targetOrgId: string): Promise<{ session: AuthSession; token: string }> {
    const user = await this.store.findUserById(userId);
    if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Session expired.');
    const membership = await this.store.findMembership(targetOrgId, userId);
    if (!membership) throw new HttpError(403, 'NOT_ORG_MEMBER', 'You are not a member of that organization.');
    const session = await this.buildSession(user, targetOrgId);
    const token = signSessionJwt({ sub: user.id, orgId: targetOrgId }, this.jwtSecret, USER_SESSION_TTL_SECONDS);
    return { session, token };
  }

  async listMembers(orgId: string): Promise<{ members: OrgMemberSummary[]; invites: OrgInvite[] }> {
    const memberships = await this.store.listMembershipsByOrg(orgId);
    const members: OrgMemberSummary[] = [];
    for (const m of memberships) {
      const u = await this.store.findUserById(m.userId);
      if (u) {
        members.push({
          userId: u.id,
          email: u.email,
          name: u.name,
          role: m.role,
          joinedAt: m.createdAt,
        });
      }
    }
    const invites = await this.store.listInvitesByOrg(orgId);
    return { members, invites };
  }

  async inviteMember(
    orgId: string,
    invitedByUserId: string,
    input: { email: string; role: OrgRole },
  ): Promise<{ invited: boolean; addedDirectly: boolean; invite?: OrgInvite }> {
    const email = input.email.trim().toLowerCase();
    if (!email || !email.includes('@')) throw new HttpError(400, 'INVALID_EMAIL', 'Enter a valid email address.');

    const existingUser = await this.store.findUserByEmail(email);
    const now = new Date().toISOString();

    if (existingUser) {
      const existingMembership = await this.store.findMembership(orgId, existingUser.id);
      if (existingMembership) {
        throw new HttpError(409, 'ALREADY_MEMBER', 'This user is already a member of your organization.');
      }
      await this.store.createMembership({
        id: `mem_${randomUUID()}`,
        orgId,
        userId: existingUser.id,
        role: input.role,
        createdAt: now,
      });
      return { invited: false, addedDirectly: true };
    }

    const invite: OrgInvite = {
      id: `inv_${randomUUID()}`,
      orgId,
      email,
      role: input.role,
      token: randomBytes(18).toString('hex'),
      invitedByUserId,
      createdAt: now,
    };
    await this.store.createInvite(invite);
    return { invited: true, addedDirectly: false, invite };
  }

  async removeMember(orgId: string, actingUserId: string, targetUserId: string): Promise<void> {
    if (actingUserId === targetUserId) {
      throw new HttpError(400, 'CANNOT_REMOVE_SELF', 'You cannot remove yourself from the organization.');
    }
    const removed = await this.store.deleteMembership(orgId, targetUserId);
    if (!removed) throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
  }

  private async buildSession(user: StoredUser, activeOrgId: string): Promise<AuthSession> {
    const memberships = await this.store.listMembershipsByUser(user.id);
    const orgs: Array<{ org: Organization; role: OrgRole }> = [];
    for (const m of memberships) {
      const org = await this.store.findOrgById(m.orgId);
      if (org) orgs.push({ org, role: m.role });
    }
    const active = orgs.find((o) => o.org.id === activeOrgId) ?? orgs[0];
    if (!active) throw new HttpError(403, 'NO_ORGANIZATION', 'No organization found for this account.');
    return {
      user: toPublicUser(user),
      org: active.org,
      role: active.role,
      orgs,
    };
  }
}
