import type { WebhookDeliveryRecord, WebhookEndpointRecord } from 'shared-types';

/** An endpoint including its signing secret. The secret never leaves the server after creation. */
export interface StoredWebhookEndpoint extends WebhookEndpointRecord {
  secret: string;
}

export interface WebhookRepository {
  createEndpoint(endpoint: StoredWebhookEndpoint): Promise<void>;
  findEndpoint(id: string): Promise<StoredWebhookEndpoint | undefined>;
  listEndpoints(): Promise<StoredWebhookEndpoint[]>;
  deleteEndpoint(id: string): Promise<boolean>;
  createDelivery(delivery: WebhookDeliveryRecord): Promise<void>;
  updateDelivery(id: string, patch: Partial<WebhookDeliveryRecord>): Promise<void>;
  findDelivery(id: string): Promise<WebhookDeliveryRecord | undefined>;
  listDeliveries(endpointId: string, limit: number): Promise<WebhookDeliveryRecord[]>;
}

export class InMemoryWebhookRepository implements WebhookRepository {
  private readonly endpoints = new Map<string, StoredWebhookEndpoint>();
  private readonly deliveries = new Map<string, WebhookDeliveryRecord>();

  async createEndpoint(endpoint: StoredWebhookEndpoint): Promise<void> {
    this.endpoints.set(endpoint.id, structuredClone(endpoint));
  }

  async findEndpoint(id: string): Promise<StoredWebhookEndpoint | undefined> {
    const found = this.endpoints.get(id);
    return found ? structuredClone(found) : undefined;
  }

  async listEndpoints(): Promise<StoredWebhookEndpoint[]> {
    return [...this.endpoints.values()].map((e) => structuredClone(e)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async deleteEndpoint(id: string): Promise<boolean> {
    return this.endpoints.delete(id);
  }

  async createDelivery(delivery: WebhookDeliveryRecord): Promise<void> {
    this.deliveries.set(delivery.id, structuredClone(delivery));
  }

  async updateDelivery(id: string, patch: Partial<WebhookDeliveryRecord>): Promise<void> {
    const existing = this.deliveries.get(id);
    if (existing) this.deliveries.set(id, { ...existing, ...patch });
  }

  async findDelivery(id: string): Promise<WebhookDeliveryRecord | undefined> {
    const found = this.deliveries.get(id);
    return found ? structuredClone(found) : undefined;
  }

  async listDeliveries(endpointId: string, limit: number): Promise<WebhookDeliveryRecord[]> {
    return [...this.deliveries.values()]
      .filter((d) => d.endpointId === endpointId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map((d) => structuredClone(d));
  }
}
