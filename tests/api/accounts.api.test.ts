import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AuthSession, DocumentRecord, PlatformAdminOverview } from 'shared-types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type PlatformServices } from '../../apps/api/src/app';
import { FixedWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter';
import { InMemoryAccountStore } from '../../apps/api/src/modules/accounts/account.repository';
import { AccountService } from '../../apps/api/src/modules/accounts/account.service';
import { InMemoryApiKeyRepository } from '../../apps/api/src/modules/developer/api-key.repository';
import { ApiKeyService } from '../../apps/api/src/modules/developer/api-key.service';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { InMemoryWebhookRepository } from '../../apps/api/src/modules/webhooks/webhook.repository';
import { WebhookService } from '../../apps/api/src/modules/webhooks/webhook.service';
import { createTextPdf } from '../helpers';
import { InMemoryDocumentRepository } from './in-memory-repository';
import { InMemoryFileStorage } from './in-memory-file-storage';
import { InMemoryJobRepository } from './in-memory-job-repository';

process.env.LOG_LEVEL = 'silent';

const ADMIN_KEY = 'test-super-admin-key';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

describe('Accounts, tenancy, and platform super admin', () => {
  let server: Server;
  let baseUrl: string;
  let documents: DocumentsService;
  let webhooks: WebhookService;

  beforeAll(async () => {
    documents = new DocumentsService(new InMemoryDocumentRepository(), new InMemoryFileStorage(), new InMemoryJobRepository(), {
      retryBaseMs: 0,
    });
    webhooks = new WebhookService(new InMemoryWebhookRepository(), {
      maxAttempts: 1,
      retryBaseMs: 0,
      timeoutMs: 1000,
      allowPrivateNetworks: false,
    });
    const platform: PlatformServices = {
      keys: new ApiKeyService(new InMemoryApiKeyRepository()),
      webhooks,
      accounts: new AccountService(new InMemoryAccountStore(), 'test-jwt-secret'),
      limiter: new FixedWindowRateLimiter(10_000),
      authEnabled: true,
      adminToken: ADMIN_KEY,
    };
    const app = createApp(documents, undefined, undefined, undefined, platform);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  });

  afterAll(async () => {
    await webhooks.drain();
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    await documents.close();
  });

  async function request<T>(method: string, path: string, options: { cookie?: string; json?: unknown; form?: FormData } = {}) {
    const headers: Record<string, string> = {};
    if (options.cookie) headers.Cookie = options.cookie;
    if (options.json !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: options.form ?? (options.json === undefined ? undefined : JSON.stringify(options.json)),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0];
    return { status: res.status, cookie, body: (await res.json()) as Envelope<T> };
  }

  async function signup(email: string, orgName: string) {
    const res = await request<{ session: AuthSession }>('POST', '/auth/signup', {
      json: { email, password: 'correct-horse-1', name: email.split('@')[0], orgName },
    });
    expect(res.status).toBe(201);
    return { cookie: res.cookie!, session: res.body.data.session };
  }

  async function upload(cookie: string, text: string) {
    const form = new FormData();
    const pdf = await createTextPdf(text);
    form.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), `${text}.pdf`);
    const res = await request<DocumentRecord>('POST', '/documents', { cookie, form });
    expect(res.status).toBe(201);
    return res.body.data;
  }

  it('rejects anonymous document access when auth is enabled', async () => {
    const res = await request('GET', '/documents');
    expect(res.status).toBe(401);
  });

  it('keeps each organization’s documents private and records the uploader', async () => {
    const alice = await signup('alice@acme.test', 'Acme');
    const bob = await signup('bob@globex.test', 'Globex');

    const aliceDoc = await upload(alice.cookie, 'Acme invoice');
    const bobDoc = await upload(bob.cookie, 'Globex invoice');
    expect(aliceDoc.orgId).toBe(alice.session.org.id);
    expect(aliceDoc.uploadedBy).toBe(alice.session.user.id);

    const aliceList = await request<DocumentRecord[]>('GET', '/documents', { cookie: alice.cookie });
    expect(aliceList.body.data.map((d) => d.id)).toEqual([aliceDoc.id]);

    const crossOrg = await request('GET', `/documents/${bobDoc.id}`, { cookie: alice.cookie });
    expect(crossOrg.status).toBe(404);
  });

  it('does not reuse another organization’s document for an identical upload', async () => {
    const carol = await signup('carol@initech.test', 'Initech');
    const dave = await signup('dave@umbrella.test', 'Umbrella');
    const first = await upload(carol.cookie, 'Shared contract');
    const second = await upload(dave.cookie, 'Shared contract');
    expect(second.id).not.toBe(first.id);
    expect(second.orgId).toBe(dave.session.org.id);
  });

  it('rejects a wrong super admin key', async () => {
    const res = await request('POST', '/auth/admin/login', { json: { key: 'not-the-key' } });
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_ADMIN_KEY');
    expect(res.cookie).toBeUndefined();
  });

  it('signs in the super admin with a session cookie that sees every organization', async () => {
    const login = await request<{ session: AuthSession }>('POST', '/auth/admin/login', { json: { key: ADMIN_KEY } });
    expect(login.status).toBe(200);
    expect(login.body.data.session.isSuperAdmin).toBe(true);
    const cookie = login.cookie!;

    const me = await request<{ authenticated: boolean; session: AuthSession }>('GET', '/auth/me', { cookie });
    expect(me.body.data.session.isSuperAdmin).toBe(true);

    const all = await request<DocumentRecord[]>('GET', '/documents', { cookie });
    expect(new Set(all.body.data.map((d) => d.orgId)).size).toBeGreaterThanOrEqual(4);

    const overview = await request<PlatformAdminOverview>('GET', '/admin/overview', { cookie });
    expect(overview.status).toBe(200);
    expect(overview.body.data.totals.organizations).toBe(4);
    const acme = overview.body.data.organizations.find((o) => o.name === 'Acme')!;
    expect(acme.documentCount).toBe(1);
    expect(acme.members.map((m) => m.email)).toEqual(['alice@acme.test']);
    const alice = overview.body.data.users.find((u) => u.email === 'alice@acme.test')!;
    expect(alice.documentCount).toBe(1);
    expect(alice.orgs).toEqual([expect.objectContaining({ orgName: 'Acme', role: 'org_admin' })]);
    expect(overview.body.data.recentDocuments[0]?.uploadedByName).toBeDefined();
  });

  it('sets a hardened session cookie with an explicit lifetime', async () => {
    const res = await fetch(`${baseUrl}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'cookie@flags.test', password: 'correct-horse-1', name: 'cookie', orgName: 'Flags' }),
    });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('di_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain(`Max-Age=${60 * 60 * 24 * 7}`);
  });

  it('revokes the session token on logout so a kept copy stops working', async () => {
    const user = await signup('logout@revoke.test', 'Revoke');
    const before = await request<{ authenticated: boolean }>('GET', '/auth/me', { cookie: user.cookie });
    expect(before.body.data.authenticated).toBe(true);

    await request('POST', '/auth/logout', { cookie: user.cookie });

    const after = await request<{ authenticated: boolean }>('GET', '/auth/me', { cookie: user.cookie });
    expect(after.body.data.authenticated).toBe(false);
    const docs = await request('GET', '/documents', { cookie: user.cookie });
    expect(docs.status).toBe(401);
  });

  it('revokes the super admin session on logout', async () => {
    const login = await request('POST', '/auth/admin/login', { json: { key: ADMIN_KEY } });
    const cookie = login.cookie!;
    await request('POST', '/auth/logout', { cookie });
    const overview = await request('GET', '/admin/overview', { cookie });
    expect(overview.status).toBe(401);
  });

  it('rejects cookie-authenticated writes from another site (CSRF)', async () => {
    const user = await signup('csrf@victim.test', 'Victim');
    const res = await fetch(`${baseUrl}/developer/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: user.cookie, Origin: 'https://evil.example' },
      body: JSON.stringify({ name: 'stolen', scopes: ['read'] }),
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as Envelope<unknown>).error?.code).toBe('CSRF_ORIGIN_REJECTED');

    const sameOrigin = await fetch(`${baseUrl}/developer/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: user.cookie, Origin: new URL(baseUrl).origin },
      body: JSON.stringify({ name: 'mine', scopes: ['read'] }),
    });
    expect(sameOrigin.status).toBe(201);
  });

  it('rejects sign-in posted from another site', async () => {
    const res = await fetch(`${baseUrl}/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ key: ADMIN_KEY }),
    });
    expect(res.status).toBe(403);
  });

  it('does not let a regular user reach the platform overview', async () => {
    const eve = await signup('eve@acme2.test', 'Acme Two');
    const res = await request('GET', '/admin/overview', { cookie: eve.cookie });
    expect(res.status).toBe(401);
  });
});
