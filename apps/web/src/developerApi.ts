import { apiPath } from './api';
import type {
  ApiKeyRecord,
  ApiKeyScope,
  ApiKeyUsage,
  CreatedApiKey,
  CreatedWebhookEndpoint,
  PlatformAdminOverview,
  PlatformEventType,
  WebhookDeliveryRecord,
  WebhookEndpointRecord,
} from './types';

/** Failed developer call. `status` lets the UI distinguish a bad token (401) from other problems. */
export class DeveloperApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'DeveloperApiError';
  }
}

/**
 * Calls for the developer console. Every request carries the operator admin token, which the
 * API accepts on any route. The token never leaves the browser except in these headers.
 */
async function call<T>(token: string | undefined, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers['X-Admin-Token'] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(apiPath(path), {
    method,
    headers,
    credentials: 'include',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => undefined)) as
    | { success: true; data: T }
    | { success: false; error: { message: string } }
    | undefined;
  if (!response.ok || !payload || !payload.success) {
    const message = payload && 'error' in payload ? payload.error.message : `Request failed (HTTP ${response.status})`;
    throw new DeveloperApiError(message, response.status);
  }
  return payload.data;
}

export const getPlatformAdminOverview = (token?: string) => call<PlatformAdminOverview>(token, 'GET', '/admin/overview');

export const listKeys = (token?: string) => call<ApiKeyRecord[]>(token, 'GET', '/developer/keys');

export const createKey = (token: string | undefined, name: string, scopes: ApiKeyScope[]) =>
  call<CreatedApiKey>(token, 'POST', '/developer/keys', { name, scopes });

export const revokeKey = (token: string | undefined, id: string) => call<ApiKeyRecord>(token, 'DELETE', `/developer/keys/${id}`);

export const rotateKey = (token: string | undefined, id: string) => call<CreatedApiKey>(token, 'POST', `/developer/keys/${id}/rotate`);

export const getUsage = (token?: string, days = 30) => call<ApiKeyUsage[]>(token, 'GET', `/developer/usage?days=${days}`);

export const listEventTypes = (token?: string) =>
  call<{ events: PlatformEventType[] }>(token, 'GET', '/webhooks/events').then((r) => r.events);

export const listEndpoints = (token?: string) => call<WebhookEndpointRecord[]>(token, 'GET', '/webhooks');

export const createEndpoint = (token: string | undefined, url: string, events: Array<PlatformEventType | '*'>) =>
  call<CreatedWebhookEndpoint>(token, 'POST', '/webhooks', { url, events });

export const deleteEndpoint = (token: string | undefined, id: string) => call<{ deleted: boolean }>(token, 'DELETE', `/webhooks/${id}`);

export const testEndpoint = (token: string | undefined, id: string) => call<WebhookDeliveryRecord>(token, 'POST', `/webhooks/${id}/test`);

export const listDeliveries = (token: string | undefined, id: string) =>
  call<WebhookDeliveryRecord[]>(token, 'GET', `/webhooks/${id}/deliveries?limit=20`);
