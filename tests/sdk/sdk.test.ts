import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/api/src/app';
import { ApiKeyService } from '../../apps/api/src/modules/developer/api-key.service';
import { InMemoryApiKeyRepository } from '../../apps/api/src/modules/developer/api-key.repository';
import { FixedWindowRateLimiter } from '../../apps/api/src/middleware/rate-limiter';
import { DocumentsService } from '../../apps/api/src/modules/documents/documents.service';
import { EventBus } from '../../apps/api/src/core/event-bus';
import { InMemoryWebhookRepository } from '../../apps/api/src/modules/webhooks/webhook.repository';
import { WebhookService } from '../../apps/api/src/modules/webhooks/webhook.service';
import { DocumentIntelligenceClient, DocumentIntelligenceError, verifyWebhookSignature, SIGNATURE_HEADER } from '../../packages/sdk/src/index';
import { createTextPdf } from '../helpers';
import { InMemoryDocumentRepository } from '../api/in-memory-repository';
import { InMemoryFileStorage } from '../api/in-memory-file-storage';
import { InMemoryJobRepository } from '../api/in-memory-job-repository';

process.env.LOG_LEVEL = 'silent';

const ADMIN = 'sdk-admin-token';

describe('SDK against the live API', () => {
  let server: Server;
  let documents: DocumentsService;
  let webhooks: WebhookService;
  let baseUrl: string;
  let admin: DocumentIntelligenceClient;
  let apiKey: string;
  let receiverServer: Server;
  let receiverUrl: string;
  const received: Array<{ headers: IncomingMessage['headers']; body: string }> = [];

  beforeAll(async () => {
    receiverServer = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.end('ok');
      });
    });
    await new Promise<void>((resolve) => receiverServer.listen(0, '127.0.0.1', () => resolve()));
    receiverUrl = `http://127.0.0.1:${(receiverServer.address() as AddressInfo).port}/hook`;

    const bus = new EventBus();
    webhooks = new WebhookService(new InMemoryWebhookRepository(), {
      maxAttempts: 2,
      retryBaseMs: 10,
      timeoutMs: 2000,
      allowPrivateNetworks: true,
    });
    bus.subscribe((event) => webhooks.handleEvent(event));

    documents = new DocumentsService(new InMemoryDocumentRepository(), new InMemoryFileStorage(), new InMemoryJobRepository(), {
      retryBaseMs: 0,
      events: bus,
    });
    documents.startWorker(20);

    const keys = new ApiKeyService(new InMemoryApiKeyRepository());
    const app = createApp(documents, undefined, undefined, undefined, {
      keys,
      webhooks,
      limiter: new FixedWindowRateLimiter(10_000),
      authEnabled: true,
      adminToken: ADMIN,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

    admin = new DocumentIntelligenceClient({ baseUrl, adminToken: ADMIN, maxRetries: 0 });
    const created = await admin.developer.keys.create({ name: 'SDK test', scopes: ['read', 'write'] });
    apiKey = created.key;
  });

  afterAll(async () => {
    await webhooks.drain();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => receiverServer.close(() => resolve()));
    await documents.close();
  });

  it('authenticates with an API key and reports its identity', async () => {
    const client = new DocumentIntelligenceClient({ baseUrl, apiKey });
    const me = await client.developer.me();
    expect(me).toMatchObject({ authenticated: true, kind: 'api_key', scopes: ['read', 'write'] });
  });

  it('uploads a document, waits for processing, and reads the normalized result', async () => {
    const client = new DocumentIntelligenceClient({ baseUrl, apiKey });
    const pdf = await createTextPdf('Invoice INV-4242 for Globex');
    const uploaded = await client.documents.upload(pdf, 'invoice.pdf', 'application/pdf');
    expect(uploaded.id).toBeTruthy();

    const settled = await client.documents.waitForDocument(uploaded.id, { intervalMs: 50, timeoutMs: 30_000 });
    expect(['completed', 'partial']).toContain(settled.status);

    const result = await client.documents.result(uploaded.id);
    expect(result.id).toBe(uploaded.id);
  });

  it('surfaces API errors as DocumentIntelligenceError with the server code', async () => {
    const client = new DocumentIntelligenceClient({ baseUrl, apiKey });
    const error = await client.documents.get('doc_does_not_exist').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DocumentIntelligenceError);
    expect((error as DocumentIntelligenceError).status).toBe(404);
  });

  it('retries reads on rate limiting and 5xx, but not writes', async () => {
    let calls = 0;
    const flaky: typeof fetch = async () => {
      calls += 1;
      if (calls < 3) {
        return new Response(JSON.stringify({ success: false, error: { code: 'RATE_LIMITED', message: 'slow' } }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '0' },
        });
      }
      return new Response(JSON.stringify({ success: true, data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const client = new DocumentIntelligenceClient({ baseUrl, apiKey, fetch: flaky, maxRetries: 3, retryBaseMs: 1 });
    await expect(client.jobs.list()).resolves.toEqual([]);
    expect(calls).toBe(3);

    let postCalls = 0;
    const failingPost: typeof fetch = async () => {
      postCalls += 1;
      return new Response(JSON.stringify({ success: false, error: { code: 'INTERNAL_ERROR', message: 'boom' } }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    const writer = new DocumentIntelligenceClient({ baseUrl, apiKey, fetch: failingPost, maxRetries: 3, retryBaseMs: 1 });
    await expect(writer.jobs.retry('job_x')).rejects.toBeInstanceOf(DocumentIntelligenceError);
    expect(postCalls).toBe(1);
  });

  it('receives signed document events through webhooks and verifies them', async () => {
    received.length = 0;
    const keyed = new DocumentIntelligenceClient({ baseUrl, apiKey });
    const created = await keyed.webhooks.create({ url: receiverUrl, events: ['document.processed'] });
    expect(created.secret.startsWith('whsec_')).toBe(true);

    const client = new DocumentIntelligenceClient({ baseUrl, apiKey });
    const uploaded = await client.documents.upload(await createTextPdf('Webhook probe INV-9001'), 'probe.pdf', 'application/pdf');
    await client.documents.waitForDocument(uploaded.id, { intervalMs: 50, timeoutMs: 30_000 });
    await webhooks.drain();

    const delivery = received.find((r) => JSON.parse(r.body).data?.documentId === uploaded.id);
    expect(delivery).toBeDefined();
    const header = String(delivery!.headers[SIGNATURE_HEADER.toLowerCase()]);
    expect(verifyWebhookSignature(created.secret, delivery!.body, header)).toEqual({ valid: true });
  });

  it('manages keys: rotate then revoke', async () => {
    const created = await admin.developer.keys.create({ name: 'Rotate me', scopes: ['read'] });
    const rotated = await admin.developer.keys.rotate(created.record.id);
    expect(rotated.record.rotatedFromId).toBe(created.record.id);

    const oldClient = new DocumentIntelligenceClient({ baseUrl, apiKey: created.key });
    await expect(oldClient.developer.me()).rejects.toMatchObject({ status: 401 });

    const revoked = await admin.developer.keys.revoke(rotated.record.id);
    expect(revoked.revokedAt).toBeTruthy();
  });
});
