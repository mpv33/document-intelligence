import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type PlatformServices } from '../../apps/api/src/app';
import { ApiKeyService } from '../../apps/api/src/modules/developer/api-key.service';
import { InMemoryApiKeyRepository } from '../../apps/api/src/modules/developer/api-key.repository';
import { FixedWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { EventBus } from '../../apps/api/src/core/event-bus';
import { InMemoryWebhookRepository } from '../../apps/api/src/modules/webhooks/webhook.repository';
import { WebhookService } from '../../apps/api/src/modules/webhooks/webhook.service';
import { verifyWebhookSignature, SIGNATURE_HEADER } from 'webhook-engine';
import { InMemoryDocumentRepository } from './in-memory-repository';
import { InMemoryFileStorage } from './in-memory-file-storage';
import { InMemoryJobRepository } from './in-memory-job-repository';

process.env.LOG_LEVEL = 'silent';

const ADMIN = 'test-admin-token';

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: { code: string; message: string };
}

interface Harness {
  baseUrl: string;
  close: () => Promise<void>;
  webhooks: WebhookService;
  bus: EventBus;
  keys: ApiKeyService;
}

async function startHarness(options: { limit?: number; allowPrivateNetworks?: boolean; maxAttempts?: number } = {}): Promise<Harness> {
  const documents = new DocumentsService(new InMemoryDocumentRepository(), new InMemoryFileStorage(), new InMemoryJobRepository(), {
    retryBaseMs: 0,
  });
  const keys = new ApiKeyService(new InMemoryApiKeyRepository());
  const bus = new EventBus();
  const webhooks = new WebhookService(new InMemoryWebhookRepository(), {
    maxAttempts: options.maxAttempts ?? 3,
    retryBaseMs: 50,
    timeoutMs: 2000,
    allowPrivateNetworks: options.allowPrivateNetworks ?? true,
  });
  bus.subscribe((event) => webhooks.handleEvent(event));

  const platform: PlatformServices = {
    keys,
    webhooks,
    limiter: new FixedWindowRateLimiter(options.limit ?? 10_000),
    authEnabled: true,
    adminToken: ADMIN,
  };
  const app = createApp(documents, undefined, platform);
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    keys,
    webhooks,
    bus,
    close: async () => {
      await webhooks.drain();
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
      await documents.close();
    },
  };
}

/** Local receiver that records every POST it gets. `status` controls its reply. */
async function startReceiver(status = 200) {
  const received: Array<{ headers: IncomingMessage['headers']; body: string }> = [];
  let replyStatus = status;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      res.statusCode = replyStatus;
      res.end('ok');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/hook`,
    received,
    setStatus: (next: number) => (replyStatus = next),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function call<T>(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; body: Envelope<T> }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Envelope<T> };
}

describe('Developer platform: auth, scopes, keys', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('keeps health and docs public', async () => {
    const res = await fetch(`${h.baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Envelope<{ milestone: string }>;
    expect(body.data.milestone).toBe('developer-platform');
  });

  it('requires an API key on business routes when auth is enabled', async () => {
    const res = await call(h.baseUrl, 'GET', '/documents');
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('API_KEY_REQUIRED');
  });

  it('rejects unknown keys', async () => {
    const res = await call(h.baseUrl, 'GET', '/documents', 'dik_live_not_a_real_key');
    expect(res.status).toBe(401);
    expect(res.body.error?.code).toBe('INVALID_API_KEY');
  });

  it('creates a key with the admin token, shows the plaintext once, and never lists it again', async () => {
    const created = await call<{ key: string; record: { id: string; scopes: string[]; prefix: string } }>(
      h.baseUrl,
      'POST',
      '/developer/keys',
      ADMIN,
      { name: 'Reader', scopes: ['read'] },
    );
    expect(created.status).toBe(201);
    expect(created.body.data.key.startsWith('dik_live_')).toBe(true);
    expect(created.body.data.record.prefix).toBe(created.body.data.key.slice(0, 13));

    const listed = await call<Array<Record<string, unknown>>>(h.baseUrl, 'GET', '/developer/keys', ADMIN);
    const serialized = JSON.stringify(listed.body.data);
    expect(serialized).not.toContain(created.body.data.key);
    expect(serialized).not.toContain('hash');
  });

  it('enforces scopes: read keys can read but not write', async () => {
    const reader = await call<{ key: string }>(h.baseUrl, 'POST', '/developer/keys', ADMIN, { name: 'R2', scopes: ['read'] });
    const readKey = reader.body.data.key;

    const read = await call(h.baseUrl, 'GET', '/documents', readKey);
    expect(read.status).toBe(200);

    const write = await call(h.baseUrl, 'POST', '/webhooks', readKey, { url: 'https://example.com/hook' });
    expect(write.status).toBe(403);
    expect(write.body.error?.code).toBe('INSUFFICIENT_SCOPE');

    const adminOnly = await call(h.baseUrl, 'GET', '/developer/keys', readKey);
    expect(adminOnly.status).toBe(403);
  });

  it('lets any valid key check its own identity via /me', async () => {
    const created = await call<{ key: string }>(h.baseUrl, 'POST', '/developer/keys', ADMIN, { name: 'Me', scopes: ['read'] });
    const me = await call<{ authenticated: boolean; kind: string; scopes: string[] }>(h.baseUrl, 'GET', '/me', created.body.data.key);
    expect(me.status).toBe(200);
    expect(me.body.data).toMatchObject({ authenticated: true, kind: 'api_key', scopes: ['read'] });
  });

  it('requires authentication for developer routes', async () => {
    const none = await call(h.baseUrl, 'GET', '/developer/usage');
    expect(none.status).toBe(401);
    expect(none.body.error?.code).toBe('AUTH_REQUIRED');

    const wrong = await call(h.baseUrl, 'GET', '/developer/usage', 'nope');
    expect(wrong.status).toBe(401);
  });

  it('revokes keys immediately', async () => {
    const created = await call<{ key: string; record: { id: string } }>(h.baseUrl, 'POST', '/developer/keys', ADMIN, {
      name: 'Temp',
      scopes: ['read'],
    });
    expect((await call(h.baseUrl, 'GET', '/documents', created.body.data.key)).status).toBe(200);

    const revoked = await call<{ revokedAt?: string }>(h.baseUrl, 'DELETE', `/developer/keys/${created.body.data.record.id}`, ADMIN);
    expect(revoked.body.data.revokedAt).toBeTruthy();

    const after = await call(h.baseUrl, 'GET', '/documents', created.body.data.key);
    expect(after.status).toBe(401);
  });

  it('rotates keys: the new key works and the old one stops working', async () => {
    const original = await call<{ key: string; record: { id: string } }>(h.baseUrl, 'POST', '/developer/keys', ADMIN, {
      name: 'Rotating',
      scopes: ['read'],
    });
    const rotated = await call<{ key: string; record: { rotatedFromId?: string } }>(
      h.baseUrl,
      'POST',
      `/developer/keys/${original.body.data.record.id}/rotate`,
      ADMIN,
    );
    expect(rotated.status).toBe(201);
    expect(rotated.body.data.record.rotatedFromId).toBe(original.body.data.record.id);
    expect(rotated.body.data.key).not.toBe(original.body.data.key);

    expect((await call(h.baseUrl, 'GET', '/documents', rotated.body.data.key)).status).toBe(200);
    expect((await call(h.baseUrl, 'GET', '/documents', original.body.data.key)).status).toBe(401);
  });

  it('rejects invalid key requests with a clear message', async () => {
    const res = await call(h.baseUrl, 'POST', '/developer/keys', ADMIN, { name: '', scopes: [] });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('INVALID_KEY_REQUEST');
  });

  it('meters usage per key', async () => {
    const created = await call<{ key: string; record: { id: string } }>(h.baseUrl, 'POST', '/developer/keys', ADMIN, {
      name: 'Metered',
      scopes: ['read'],
    });
    for (let i = 0; i < 3; i += 1) await call(h.baseUrl, 'GET', '/documents', created.body.data.key);

    // Usage is recorded when the response finishes, so poll briefly.
    let usage: Array<{ keyId: string; totalRequests: number }> = [];
    for (let i = 0; i < 40; i += 1) {
      usage = (await call<Array<{ keyId: string; totalRequests: number }>>(h.baseUrl, 'GET', '/developer/usage', ADMIN)).body.data;
      if (usage.find((u) => u.keyId === created.body.data.record.id)?.totalRequests === 3) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(usage.find((u) => u.keyId === created.body.data.record.id)?.totalRequests).toBe(3);
  });
});

describe('Developer platform: rate limiting', () => {
  it('returns 429 with Retry-After once the window is exhausted', async () => {
    const h = await startHarness({ limit: 3 });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 4; i += 1) {
        const res = await fetch(`${h.baseUrl}/documents`, { headers: { Authorization: 'Bearer dik_live_unknown' } });
        statuses.push(res.status);
        if (res.status === 429) {
          expect(res.headers.get('retry-after')).toBeTruthy();
        }
      }
      // The first three requests reach key validation (401); the fourth is throttled before it.
      expect(statuses).toEqual([401, 401, 401, 429]);
    } finally {
      await h.close();
    }
  });
});

describe('Developer platform: webhooks', () => {
  let h: Harness;
  let receiver: Awaited<ReturnType<typeof startReceiver>>;
  let adminKey: string;

  beforeAll(async () => {
    h = await startHarness({ maxAttempts: 2 });
    receiver = await startReceiver(200);
    const created = await call<{ key: string }>(h.baseUrl, 'POST', '/developer/keys', ADMIN, { name: 'Ops', scopes: ['read', 'write'] });
    adminKey = created.body.data.key;
  });
  afterAll(async () => {
    await h.close();
    await receiver.close();
  });

  it('lists the supported event types', async () => {
    const res = await call<{ events: string[] }>(h.baseUrl, 'GET', '/webhooks/events', adminKey);
    expect(res.body.data.events).toContain('document.processed');
    expect(res.body.data.events).toContain('webhook.test');
    expect(res.body.data.events).not.toContain('audit.completed');
  });

  it('refuses private targets unless they are explicitly allowed', async () => {
    const strict = await startHarness({ allowPrivateNetworks: false });
    try {
      const res = await call(strict.baseUrl, 'POST', '/developer/keys', ADMIN, { name: 'x', scopes: ['admin'] });
      const key = res.body.data.key;
      const blocked = await call(strict.baseUrl, 'POST', '/webhooks', key, { url: receiver.url });
      expect(blocked.status).toBe(400);
      expect(blocked.body.error?.code).toBe('INVALID_WEBHOOK_URL');
    } finally {
      await strict.close();
    }
  });

  it('rejects unknown event types', async () => {
    const res = await call(h.baseUrl, 'POST', '/webhooks', adminKey, { url: receiver.url, events: ['nope.bad'] });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('INVALID_WEBHOOK_REQUEST');
  });

  it('creates an endpoint, returns the secret once, and hides it afterwards', async () => {
    const created = await call<{ secret: string; endpoint: { id: string; events: string[] } }>(h.baseUrl, 'POST', '/webhooks', adminKey, {
      url: receiver.url,
      events: ['webhook.test', 'document.processed'],
    });
    expect(created.status).toBe(201);
    expect(created.body.data.secret.startsWith('whsec_')).toBe(true);

    const listed = await call<Array<Record<string, unknown>>>(h.baseUrl, 'GET', '/webhooks', adminKey);
    expect(JSON.stringify(listed.body.data)).not.toContain(created.body.data.secret);
  });

  it('delivers a signed test event that the receiver can verify', async () => {
    receiver.received.length = 0;
    const created = await call<{ secret: string; endpoint: { id: string } }>(h.baseUrl, 'POST', '/webhooks', adminKey, {
      url: receiver.url,
      events: ['webhook.test'],
    });
    const test = await call<{ status: string; attempts: number; responseStatus: number }>(
      h.baseUrl,
      'POST',
      `/webhooks/${created.body.data.endpoint.id}/test`,
      adminKey,
    );
    expect(test.status).toBe(200);
    expect(test.body.data).toMatchObject({ status: 'succeeded', attempts: 1, responseStatus: 200 });

    expect(receiver.received).toHaveLength(1);
    const delivery = receiver.received[0]!;
    const header = String(delivery.headers[SIGNATURE_HEADER.toLowerCase()]);
    expect(verifyWebhookSignature(created.body.data.secret, delivery.body, header)).toEqual({ valid: true });
    expect(JSON.parse(delivery.body)).toMatchObject({ type: 'webhook.test' });
  });

  it('forwards platform events to subscribed endpoints only', async () => {
    receiver.received.length = 0;
    const onlyDocs = await call<{ endpoint: { id: string } }>(h.baseUrl, 'POST', '/webhooks', adminKey, {
      url: receiver.url,
      events: ['document.processed'],
    });
    expect(onlyDocs.status).toBe(201);

    h.webhooks.publish('document.failed', { documentId: 'doc_2' });
    h.webhooks.publish('document.processed', { documentId: 'doc_1' });
    await h.webhooks.drain();

    const types = receiver.received.map((r) => JSON.parse(r.body).type as string);
    expect(types).toContain('document.processed');
    expect(types).not.toContain('document.failed');
  });

  it('retries failed deliveries and then marks them failed', async () => {
    receiver.setStatus(500);
    const created = await call<{ endpoint: { id: string } }>(h.baseUrl, 'POST', '/webhooks', adminKey, {
      url: receiver.url,
      events: ['webhook.test'],
    });
    const test = await call<{ status: string; attempts: number; error: string }>(
      h.baseUrl,
      'POST',
      `/webhooks/${created.body.data.endpoint.id}/test`,
      adminKey,
    );
    // The first attempt fails; the scheduled retry runs in the background.
    expect(test.body.data.status).toBe('pending');
    await h.webhooks.drain();

    const deliveries = await call<Array<{ status: string; attempts: number; maxAttempts: number; error?: string }>>(
      h.baseUrl,
      'GET',
      `/webhooks/${created.body.data.endpoint.id}/deliveries`,
      adminKey,
    );
    const [latest] = deliveries.body.data;
    expect(latest).toMatchObject({ status: 'failed', attempts: 2, maxAttempts: 2 });
    expect(latest?.error).toContain('HTTP 500');
    receiver.setStatus(200);
  });

  it('deletes endpoints', async () => {
    const created = await call<{ endpoint: { id: string } }>(h.baseUrl, 'POST', '/webhooks', adminKey, { url: receiver.url });
    const removed = await call(h.baseUrl, 'DELETE', `/webhooks/${created.body.data.endpoint.id}`, adminKey);
    expect(removed.status).toBe(200);
    const again = await call(h.baseUrl, 'DELETE', `/webhooks/${created.body.data.endpoint.id}`, adminKey);
    expect(again.status).toBe(404);
  });
});
