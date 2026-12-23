import { randomBytes, randomUUID } from 'node:crypto';
import {
  PLATFORM_EVENT_TYPES,
  type CreateWebhookEndpointRequest,
  type CreatedWebhookEndpoint,
  type PlatformEvent,
  type PlatformEventType,
  type WebhookDeliveryRecord,
  type WebhookEndpointRecord,
} from 'shared-types';
import { checkWebhookUrl, signWebhookPayload, SIGNATURE_HEADER } from 'webhook-engine';
import { HttpError } from '../../core/http-error';
import { logger } from '../../core/logger';
import type { StoredWebhookEndpoint, WebhookRepository } from './webhook.repository';

export interface WebhookServiceOptions {
  maxAttempts: number;
  retryBaseMs: number;
  timeoutMs: number;
  allowPrivateNetworks: boolean;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

const MAX_RETRY_DELAY_MS = 10 * 60_000;

function toPublic(endpoint: StoredWebhookEndpoint): WebhookEndpointRecord {
  const { secret: _secret, ...record } = endpoint;
  return record;
}

/**
 * Registers webhook endpoints and delivers platform events to them.
 *
 * Each delivery is signed with the endpoint's secret (`DI-Signature`), retried with exponential
 * backoff on failure, and timed out after `timeoutMs`. Redirects are not followed, so a receiver
 * can't bounce us toward an internal address.
 */
export class WebhookService {
  private readonly inFlight = new Set<Promise<unknown>>();
  private readonly timers = new Set<NodeJS.Timeout>();
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => Date;

  constructor(
    private readonly repo: WebhookRepository,
    private readonly options: WebhookServiceOptions,
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => new Date());
  }

  async createEndpoint(request: CreateWebhookEndpointRequest, orgId?: string): Promise<CreatedWebhookEndpoint> {
    const check = checkWebhookUrl(request.url ?? '', { allowPrivateNetworks: this.options.allowPrivateNetworks });
    if (!check.ok) throw new HttpError(400, 'INVALID_WEBHOOK_URL', check.reason);

    const events = request.events?.length ? [...new Set(request.events)] : (['*'] as const);
    const allowed = new Set<string>([...PLATFORM_EVENT_TYPES, '*']);
    const unknown = events.filter((e) => !allowed.has(e));
    if (unknown.length > 0) {
      throw new HttpError(400, 'UNKNOWN_EVENT_TYPE', `Unknown event types: ${unknown.join(', ')}.`, { allowed: [...allowed] });
    }

    const timestamp = this.now().toISOString();
    const stored: StoredWebhookEndpoint = {
      id: `whk_${randomUUID()}`,
      ...(orgId ? { orgId } : {}),
      url: check.url.toString(),
      events: [...events],
      active: true,
      createdAt: timestamp,
      updatedAt: timestamp,
      secret: `whsec_${randomBytes(32).toString('base64url')}`,
    };
    await this.repo.createEndpoint(stored);
    return { secret: stored.secret, endpoint: toPublic(stored) };
  }

  async listEndpoints(orgId?: string): Promise<WebhookEndpointRecord[]> {
    const all = (await this.repo.listEndpoints()).map(toPublic);
    return orgId ? all.filter((e) => e.orgId === orgId) : all;
  }

  async deleteEndpoint(id: string): Promise<void> {
    const deleted = await this.repo.deleteEndpoint(id);
    if (!deleted) throw new HttpError(404, 'WEBHOOK_NOT_FOUND', `Webhook endpoint "${id}" was not found.`);
  }

  async listDeliveries(endpointId: string, limit = 50): Promise<WebhookDeliveryRecord[]> {
    await this.requireEndpoint(endpointId);
    return this.repo.listDeliveries(endpointId, Math.min(Math.max(limit, 1), 200));
  }

  /** Sends a `webhook.test` event to one endpoint and resolves with the first attempt's outcome. */
  async sendTest(endpointId: string): Promise<WebhookDeliveryRecord> {
    const endpoint = await this.requireEndpoint(endpointId);
    const event = this.buildEvent('webhook.test', { message: 'Test event from Document Intelligence.', endpointId });
    const deliveryId = await this.enqueue(endpoint, event);
    const delivery = await this.repo.findDelivery(deliveryId);
    if (!delivery) throw new HttpError(500, 'DELIVERY_LOST', 'The test delivery could not be read back.');
    return delivery;
  }

  /** Fans an event out to every active endpoint subscribed to its type. Never throws; delivery is async. */
  publish(type: PlatformEventType, data: Record<string, unknown>): void {
    const event = this.buildEvent(type, data);
    this.track(this.dispatch(event));
  }

  /** Bus listener: forwards an already-created event to subscribed endpoints. */
  handleEvent(event: PlatformEvent): void {
    this.track(this.dispatch(event));
  }

  /** Resolves once all in-flight and scheduled deliveries have finished. Used by tests and shutdown. */
  async drain(): Promise<void> {
    while (this.inFlight.size > 0 || this.timers.size > 0) {
      if (this.inFlight.size > 0) {
        await Promise.allSettled([...this.inFlight]);
      } else {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    }
  }

  private async dispatch(event: PlatformEvent): Promise<void> {
    const endpoints = await this.repo.listEndpoints();
    const matching = endpoints.filter(
      (e) => e.active && (e.events.includes('*') || e.events.includes(event.type)),
    );
    await Promise.allSettled(matching.map((endpoint) => this.enqueue(endpoint, event)));
  }

  /** Records a pending delivery, makes the first attempt, and returns the delivery id. */
  private async enqueue(endpoint: StoredWebhookEndpoint, event: PlatformEvent): Promise<string> {
    const timestamp = this.now().toISOString();
    const delivery: WebhookDeliveryRecord = {
      id: `dlv_${randomUUID()}`,
      endpointId: endpoint.id,
      eventId: event.id,
      eventType: event.type,
      status: 'pending',
      attempts: 0,
      maxAttempts: this.options.maxAttempts,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.repo.createDelivery(delivery);
    await this.attempt(delivery.id, endpoint.id, event, 1);
    return delivery.id;
  }

  private async attempt(deliveryId: string, endpointId: string, event: PlatformEvent, attemptNumber: number): Promise<void> {
    const endpoint = await this.repo.findEndpoint(endpointId);
    if (!endpoint || !endpoint.active) {
      await this.repo.updateDelivery(deliveryId, {
        status: 'failed',
        error: 'Endpoint was deleted or disabled before delivery.',
        nextAttemptAt: undefined,
        updatedAt: this.now().toISOString(),
      });
      return;
    }

    const body = JSON.stringify(event);
    const timestamp = Math.floor(this.now().getTime() / 1000);
    const signature = signWebhookPayload(endpoint.secret, body, timestamp);

    let responseStatus: number | undefined;
    let error: string | undefined;
    try {
      const response = await this.fetchImpl(endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'document-intelligence-webhooks/1.0',
          [SIGNATURE_HEADER]: signature,
          'DI-Event': event.type,
          'DI-Event-Id': event.id,
          'DI-Delivery-Id': deliveryId,
        },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      responseStatus = response.status;
      await response.body?.cancel().catch(() => undefined);
      if (response.ok) {
        await this.repo.updateDelivery(deliveryId, {
          status: 'succeeded',
          attempts: attemptNumber,
          responseStatus,
          error: undefined,
          nextAttemptAt: undefined,
          updatedAt: this.now().toISOString(),
        });
        return;
      }
      error = `Endpoint responded with HTTP ${response.status}.`;
    } catch (caught) {
      error = caught instanceof Error && caught.name === 'TimeoutError'
        ? `Endpoint did not respond within ${this.options.timeoutMs} ms.`
        : `Request failed: ${caught instanceof Error ? caught.message : 'unknown error'}`;
    }

    const exhausted = attemptNumber >= this.options.maxAttempts;
    const delayMs = Math.min(this.options.retryBaseMs * 2 ** (attemptNumber - 1), MAX_RETRY_DELAY_MS);
    const nextAt = new Date(this.now().getTime() + delayMs).toISOString();
    await this.repo.updateDelivery(deliveryId, {
      status: exhausted ? 'failed' : 'pending',
      attempts: attemptNumber,
      responseStatus,
      error,
      nextAttemptAt: exhausted ? undefined : nextAt,
      updatedAt: this.now().toISOString(),
    });
    logger.warn('webhook_delivery_attempt_failed', { deliveryId, attemptNumber, exhausted, error });

    if (!exhausted) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        this.track(this.attempt(deliveryId, endpointId, event, attemptNumber + 1));
      }, delayMs);
      timer.unref();
      this.timers.add(timer);
    }
  }

  private buildEvent(type: PlatformEventType, data: Record<string, unknown>): PlatformEvent {
    return { id: `evt_${randomUUID()}`, type, createdAt: this.now().toISOString(), data };
  }

  private track(promise: Promise<unknown>): void {
    this.inFlight.add(promise);
    promise
      .catch((error: unknown) => logger.error('webhook_dispatch_failed', { error }))
      .finally(() => this.inFlight.delete(promise));
  }

  private async requireEndpoint(id: string): Promise<StoredWebhookEndpoint> {
    const endpoint = await this.repo.findEndpoint(id);
    if (!endpoint) throw new HttpError(404, 'WEBHOOK_NOT_FOUND', `Webhook endpoint "${id}" was not found.`);
    return endpoint;
  }
}
