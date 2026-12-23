import type { Organization, OrgInvite, OrgMembership, UserAccount } from 'shared-types';

export interface StoredUser extends UserAccount {
  passwordHash: string;
}

export interface AccountStore {
  createUser(user: StoredUser): Promise<void>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  listUsers(): Promise<StoredUser[]>;

  createOrg(org: Organization): Promise<void>;
  findOrgById(id: string): Promise<Organization | null>;
  listOrgs(): Promise<Organization[]>;

  createMembership(membership: OrgMembership): Promise<void>;
  findMembership(orgId: string, userId: string): Promise<OrgMembership | null>;
  listMembershipsByUser(userId: string): Promise<OrgMembership[]>;
  listMembershipsByOrg(orgId: string): Promise<OrgMembership[]>;
  listAllMemberships(): Promise<OrgMembership[]>;
  deleteMembership(orgId: string, userId: string): Promise<boolean>;

  createInvite(invite: OrgInvite): Promise<void>;
  findInviteByToken(token: string): Promise<OrgInvite | null>;
  listInvitesByOrg(orgId: string): Promise<OrgInvite[]>;
  markInviteAccepted(id: string, acceptedAt: string): Promise<void>;

  /** Marks a session token id as revoked until `expiresAt`, after which the token is expired anyway. */
  revokeSession(jti: string, expiresAt: Date): Promise<void>;
  isSessionRevoked(jti: string): Promise<boolean>;
}

export class InMemoryAccountStore implements AccountStore {
  private readonly users = new Map<string, StoredUser>();
  private readonly orgs = new Map<string, Organization>();
  private readonly memberships = new Map<string, OrgMembership>();
  private readonly invites = new Map<string, OrgInvite>();
  private readonly revokedSessions = new Map<string, number>();

  async createUser(user: StoredUser): Promise<void> {
    this.users.set(user.id, { ...user });
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const normalized = email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === normalized) return { ...u };
    }
    return null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const u = this.users.get(id);
    return u ? { ...u } : null;
  }

  async listUsers(): Promise<StoredUser[]> {
    return [...this.users.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createOrg(org: Organization): Promise<void> {
    this.orgs.set(org.id, { ...org });
  }

  async findOrgById(id: string): Promise<Organization | null> {
    const o = this.orgs.get(id);
    return o ? { ...o } : null;
  }

  async listOrgs(): Promise<Organization[]> {
    return [...this.orgs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async createMembership(membership: OrgMembership): Promise<void> {
    this.memberships.set(membership.id, { ...membership });
  }

  async findMembership(orgId: string, userId: string): Promise<OrgMembership | null> {
    for (const m of this.memberships.values()) {
      if (m.orgId === orgId && m.userId === userId) return { ...m };
    }
    return null;
  }

  async listMembershipsByUser(userId: string): Promise<OrgMembership[]> {
    return [...this.memberships.values()].filter((m) => m.userId === userId);
  }

  async listMembershipsByOrg(orgId: string): Promise<OrgMembership[]> {
    return [...this.memberships.values()].filter((m) => m.orgId === orgId);
  }

  async listAllMemberships(): Promise<OrgMembership[]> {
    return [...this.memberships.values()];
  }

  async deleteMembership(orgId: string, userId: string): Promise<boolean> {
    for (const [id, m] of this.memberships.entries()) {
      if (m.orgId === orgId && m.userId === userId) {
        this.memberships.delete(id);
        return true;
      }
    }
    return false;
  }

  async createInvite(invite: OrgInvite): Promise<void> {
    this.invites.set(invite.id, { ...invite });
  }

  async findInviteByToken(token: string): Promise<OrgInvite | null> {
    for (const inv of this.invites.values()) {
      if (inv.token === token) return { ...inv };
    }
    return null;
  }

  async listInvitesByOrg(orgId: string): Promise<OrgInvite[]> {
    return [...this.invites.values()]
      .filter((i) => i.orgId === orgId && !i.acceptedAt)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markInviteAccepted(id: string, acceptedAt: string): Promise<void> {
    const inv = this.invites.get(id);
    if (inv) inv.acceptedAt = acceptedAt;
  }

  async revokeSession(jti: string, expiresAt: Date): Promise<void> {
    this.revokedSessions.set(jti, expiresAt.getTime());
  }

  async isSessionRevoked(jti: string): Promise<boolean> {
    const expiresAt = this.revokedSessions.get(jti);
    if (expiresAt === undefined) return false;
    if (expiresAt <= Date.now()) {
      this.revokedSessions.delete(jti);
      return false;
    }
    return true;
  }
}
