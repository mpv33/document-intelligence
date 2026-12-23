import type { Collection, Db } from 'mongodb';
import type { Organization, OrgInvite, OrgMembership } from 'shared-types';
import type { AccountStore, StoredUser } from './account.repository';

export class MongoAccountRepository implements AccountStore {
  private readonly users: Collection<StoredUser>;
  private readonly orgs: Collection<Organization>;
  private readonly memberships: Collection<OrgMembership>;
  private readonly invites: Collection<OrgInvite>;
  private readonly revokedSessions: Collection<{ jti: string; expiresAt: Date }>;

  constructor(db: Db) {
    this.users = db.collection<StoredUser>('users');
    this.orgs = db.collection<Organization>('organizations');
    this.memberships = db.collection<OrgMembership>('org_memberships');
    this.invites = db.collection<OrgInvite>('org_invites');
    this.revokedSessions = db.collection<{ jti: string; expiresAt: Date }>('revoked_sessions');
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.users.createIndex({ id: 1 }, { unique: true }),
      this.users.createIndex({ email: 1 }, { unique: true }),
      this.orgs.createIndex({ id: 1 }, { unique: true }),
      this.memberships.createIndex({ id: 1 }, { unique: true }),
      this.memberships.createIndex({ orgId: 1, userId: 1 }, { unique: true }),
      this.memberships.createIndex({ userId: 1 }),
      this.invites.createIndex({ id: 1 }, { unique: true }),
      this.invites.createIndex({ token: 1 }, { unique: true }),
      this.invites.createIndex({ orgId: 1 }),
      this.revokedSessions.createIndex({ jti: 1 }, { unique: true }),
      this.revokedSessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ]);
  }

  async createUser(user: StoredUser): Promise<void> {
    await this.users.insertOne({ ...user, email: user.email.toLowerCase() });
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    return this.users.findOne({ email: email.toLowerCase() }, { projection: { _id: 0 } });
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    return this.users.findOne({ id }, { projection: { _id: 0 } });
  }

  async listUsers(): Promise<StoredUser[]> {
    return this.users.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
  }

  async createOrg(org: Organization): Promise<void> {
    await this.orgs.insertOne({ ...org });
  }

  async findOrgById(id: string): Promise<Organization | null> {
    return this.orgs.findOne({ id }, { projection: { _id: 0 } });
  }

  async listOrgs(): Promise<Organization[]> {
    return this.orgs.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
  }

  async createMembership(membership: OrgMembership): Promise<void> {
    await this.memberships.insertOne({ ...membership });
  }

  async findMembership(orgId: string, userId: string): Promise<OrgMembership | null> {
    return this.memberships.findOne({ orgId, userId }, { projection: { _id: 0 } });
  }

  async listMembershipsByUser(userId: string): Promise<OrgMembership[]> {
    return this.memberships.find({ userId }, { projection: { _id: 0 } }).toArray();
  }

  async listMembershipsByOrg(orgId: string): Promise<OrgMembership[]> {
    return this.memberships.find({ orgId }, { projection: { _id: 0 } }).toArray();
  }

  async listAllMemberships(): Promise<OrgMembership[]> {
    return this.memberships.find({}, { projection: { _id: 0 } }).toArray();
  }

  async deleteMembership(orgId: string, userId: string): Promise<boolean> {
    const res = await this.memberships.deleteOne({ orgId, userId });
    return res.deletedCount > 0;
  }

  async createInvite(invite: OrgInvite): Promise<void> {
    await this.invites.insertOne({ ...invite });
  }

  async findInviteByToken(token: string): Promise<OrgInvite | null> {
    return this.invites.findOne({ token }, { projection: { _id: 0 } });
  }

  async listInvitesByOrg(orgId: string): Promise<OrgInvite[]> {
    return this.invites
      .find({ orgId, acceptedAt: { $exists: false } }, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
  }

  async markInviteAccepted(id: string, acceptedAt: string): Promise<void> {
    await this.invites.updateOne({ id }, { $set: { acceptedAt } });
  }

  async revokeSession(jti: string, expiresAt: Date): Promise<void> {
    await this.revokedSessions.updateOne({ jti }, { $set: { jti, expiresAt } }, { upsert: true });
  }

  async isSessionRevoked(jti: string): Promise<boolean> {
    const found = await this.revokedSessions.findOne({ jti, expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } });
    return found !== null;
  }
}
