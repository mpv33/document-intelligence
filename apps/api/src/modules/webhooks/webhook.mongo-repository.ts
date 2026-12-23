import type { Collection, Db } from 'mongodb';
import type { WebhookDeliveryRecord } from 'shared-types';
import type { StoredWebhookEndpoint, WebhookRepository } from './webhook.repository';

type EndpointDoc = StoredWebhookEndpoint & { _id: string };
type DeliveryDoc = WebhookDeliveryRecord & { _id: string };

export class MongoWebhookRepository implements WebhookRepository {
  private readonly endpoints: Collection<EndpointDoc>;
  private readonly deliveries: Collection<DeliveryDoc>;

  constructor(db: Db) {
    this.endpoints = db.collection<EndpointDoc>('webhook_endpoints');
    this.deliveries = db.collection<DeliveryDoc>('webhook_deliveries');
  }

  async ensureIndexes(): Promise<void> {
    await this.deliveries.createIndex({ endpointId: 1, createdAt: -1 });
  }

  async createEndpoint(endpoint: StoredWebhookEndpoint): Promise<void> {
    await this.endpoints.insertOne({ ...endpoint, _id: endpoint.id });
  }

  async findEndpoint(id: string): Promise<StoredWebhookEndpoint | undefined> {
    const doc = await this.endpoints.findOne({ _id: id });
    return doc ? stripId(doc) : undefined;
  }

  async listEndpoints(): Promise<StoredWebhookEndpoint[]> {
    const docs = await this.endpoints.find({}).sort({ createdAt: -1 }).toArray();
    return docs.map(stripId);
  }

  async deleteEndpoint(id: string): Promise<boolean> {
    const result = await this.endpoints.deleteOne({ _id: id });
    return result.deletedCount === 1;
  }

  async createDelivery(delivery: WebhookDeliveryRecord): Promise<void> {
    await this.deliveries.insertOne({ ...delivery, _id: delivery.id });
  }

  async updateDelivery(id: string, patch: Partial<WebhookDeliveryRecord>): Promise<void> {
    await this.deliveries.updateOne({ _id: id }, { $set: patch });
  }

  async findDelivery(id: string): Promise<WebhookDeliveryRecord | undefined> {
    const doc = await this.deliveries.findOne({ _id: id });
    return doc ? stripDeliveryId(doc) : undefined;
  }

  async listDeliveries(endpointId: string, limit: number): Promise<WebhookDeliveryRecord[]> {
    const docs = await this.deliveries.find({ endpointId }).sort({ createdAt: -1 }).limit(limit).toArray();
    return docs.map(stripDeliveryId);
  }
}

function stripId(doc: EndpointDoc): StoredWebhookEndpoint {
  const { _id: _ignored, ...rest } = doc;
  return rest;
}

function stripDeliveryId(doc: DeliveryDoc): WebhookDeliveryRecord {
  const { _id: _ignored, ...rest } = doc;
  return rest;
}
