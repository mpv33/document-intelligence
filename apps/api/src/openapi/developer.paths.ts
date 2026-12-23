import { envelope, errorResponse, idParam, json, ref } from './helpers';

const keyRecord = {
  type: 'object',
  properties: {
    id: { type: 'string', example: 'key_3f2a…' },
    name: { type: 'string', example: 'CI pipeline' },
    prefix: { type: 'string', example: 'dik_live_a1b2' },
    scopes: { type: 'array', items: { type: 'string', enum: ['read', 'write', 'admin'] } },
    createdAt: { type: 'string', format: 'date-time' },
    lastUsedAt: { type: 'string', format: 'date-time' },
    revokedAt: { type: 'string', format: 'date-time' },
    rotatedFromId: { type: 'string' },
  },
};

const endpointRecord = {
  type: 'object',
  properties: {
    id: { type: 'string', example: 'whk_9c1…' },
    url: { type: 'string', format: 'uri' },
    events: { type: 'array', items: { type: 'string' }, example: ['document.processed', 'audit.completed'] },
    active: { type: 'boolean' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const deliveryRecord = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    endpointId: { type: 'string' },
    eventId: { type: 'string' },
    eventType: { type: 'string' },
    status: { type: 'string', enum: ['pending', 'succeeded', 'failed'] },
    attempts: { type: 'integer' },
    maxAttempts: { type: 'integer' },
    responseStatus: { type: 'integer' },
    error: { type: 'string' },
    nextAttemptAt: { type: 'string', format: 'date-time' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const adminSecurity = [{ AdminToken: [] }, { ApiKey: ['admin'] }];
const keySecurity = [{ ApiKey: [] }];

export const developerSchemas = {
  ApiKey: keyRecord,
  CreatedApiKey: {
    type: 'object',
    properties: {
      key: { type: 'string', description: 'Plaintext key. Shown only once.', example: 'dik_live_…' },
      record: ref('ApiKey'),
    },
  },
  ApiKeyUsage: {
    type: 'object',
    properties: {
      keyId: { type: 'string' },
      name: { type: 'string' },
      totalRequests: { type: 'integer' },
      days: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            day: { type: 'string', example: '2026-12-23' },
            requests: { type: 'integer' },
            reads: { type: 'integer' },
            writes: { type: 'integer' },
            errors: { type: 'integer' },
          },
        },
      },
    },
  },
  WebhookEndpoint: endpointRecord,
  CreatedWebhookEndpoint: {
    type: 'object',
    properties: {
      secret: { type: 'string', description: 'Signing secret. Shown only once.', example: 'whsec_…' },
      endpoint: ref('WebhookEndpoint'),
    },
  },
  WebhookDelivery: deliveryRecord,
};

export const developerPaths = {
  '/me': {
    get: {
      tags: ['Developer Platform'],
      summary: 'Check the current credential',
      description: 'Returns whether the request is authenticated, which kind of credential it used, and its scopes. Any valid key can call this.',
      security: keySecurity,
      responses: {
        200: {
          description: 'Identity of the caller',
          content: json(
            envelope({
              type: 'object',
              properties: {
                authenticated: { type: 'boolean' },
                kind: { type: 'string', enum: ['api_key', 'admin_token', 'anonymous'] },
                keyId: { type: 'string', nullable: true },
                scopes: { type: 'array', items: { type: 'string' } },
              },
            }),
          ),
        },
        401: errorResponse('Missing or invalid API key'),
      },
    },
  },
  '/developer/keys': {
    get: {
      tags: ['Developer Platform'],
      summary: 'List API keys',
      description: 'Lists keys with metadata. Plaintext keys and hashes are never returned.',
      security: adminSecurity,
      responses: {
        200: { description: 'Keys, newest first', content: json(envelope({ type: 'array', items: ref('ApiKey') })) },
        401: errorResponse('Admin token or admin-scoped key required'),
        403: errorResponse('Key lacks the admin scope'),
      },
    },
    post: {
      tags: ['Developer Platform'],
      summary: 'Create an API key',
      description: 'Creates a key with the given scopes. The response is the only time the plaintext key is shown, so store it securely.',
      security: adminSecurity,
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['name', 'scopes'],
          properties: {
            name: { type: 'string', maxLength: 80, example: 'CI pipeline' },
            scopes: { type: 'array', minItems: 1, items: { type: 'string', enum: ['read', 'write', 'admin'] } },
          },
        }),
      },
      responses: {
        201: { description: 'Key created', content: json(envelope(ref('CreatedApiKey'))) },
        400: errorResponse('Invalid name or scopes'),
        401: errorResponse('Admin token required'),
      },
    },
  },
  '/developer/keys/{id}': {
    parameters: [idParam],
    delete: {
      tags: ['Developer Platform'],
      summary: 'Revoke an API key',
      description: 'Revokes the key immediately. Revocation cannot be undone; create a new key instead.',
      security: adminSecurity,
      responses: {
        200: { description: 'Key revoked', content: json(envelope(ref('ApiKey'))) },
        404: errorResponse('Key not found'),
      },
    },
  },
  '/developer/keys/{id}/rotate': {
    parameters: [idParam],
    post: {
      tags: ['Developer Platform'],
      summary: 'Rotate an API key',
      description: 'Creates a replacement with the same name and scopes, then revokes the old key. Update your clients before the old key is used again.',
      security: adminSecurity,
      responses: {
        201: { description: 'Replacement key (plaintext shown once)', content: json(envelope(ref('CreatedApiKey'))) },
        404: errorResponse('Key not found'),
        409: errorResponse('Key is already revoked'),
      },
    },
  },
  '/developer/usage': {
    get: {
      tags: ['Developer Platform'],
      summary: 'Get API key usage',
      description: 'Daily request counts per key (reads, writes, errors) for metering and quota reviews.',
      security: adminSecurity,
      parameters: [{ name: 'days', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 90, default: 30 } }],
      responses: {
        200: { description: 'Usage by key', content: json(envelope({ type: 'array', items: ref('ApiKeyUsage') })) },
      },
    },
  },
  '/webhooks/events': {
    get: {
      tags: ['Webhooks'],
      summary: 'List subscribable event types',
      security: keySecurity,
      responses: { 200: { description: 'Event types', content: json(envelope({ type: 'object', properties: { events: { type: 'array', items: { type: 'string' } } } })) } },
    },
  },
  '/webhooks': {
    get: {
      tags: ['Webhooks'],
      summary: 'List webhook endpoints',
      security: keySecurity,
      responses: { 200: { description: 'Endpoints (secrets are never returned)', content: json(envelope({ type: 'array', items: ref('WebhookEndpoint') })) } },
    },
    post: {
      tags: ['Webhooks'],
      summary: 'Register a webhook endpoint',
      description:
        'Registers a public HTTPS (or HTTP) URL. Each delivery carries a `DI-Signature: t=<unix>,v1=<hmac>` header computed over `<t>.<rawBody>` with the returned secret. Verify it and reject timestamps older than 5 minutes.',
      security: keySecurity,
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['url'],
          properties: {
            url: { type: 'string', format: 'uri', example: 'https://example.com/hooks/document-intelligence' },
            events: {
              type: 'array',
              description: 'Event types to receive. Omit (or send `*`) for all events.',
              items: { type: 'string' },
              example: ['document.processed', 'agent.run.waiting_approval'],
            },
          },
        }),
      },
      responses: {
        201: { description: 'Endpoint created. `secret` is shown only once.', content: json(envelope(ref('CreatedWebhookEndpoint'))) },
        400: errorResponse('Invalid URL (private addresses are blocked) or unknown event type'),
        403: errorResponse('Key lacks write scope'),
      },
    },
  },
  '/webhooks/{id}': {
    parameters: [idParam],
    delete: {
      tags: ['Webhooks'],
      summary: 'Delete a webhook endpoint',
      security: keySecurity,
      responses: { 200: { description: 'Deleted' }, 404: errorResponse('Endpoint not found') },
    },
  },
  '/webhooks/{id}/test': {
    parameters: [idParam],
    post: {
      tags: ['Webhooks'],
      summary: 'Send a test event',
      description: 'Sends a signed `webhook.test` event and returns the first attempt’s outcome.',
      security: keySecurity,
      responses: {
        200: { description: 'Delivery record', content: json(envelope(ref('WebhookDelivery'))) },
        404: errorResponse('Endpoint not found'),
      },
    },
  },
  '/webhooks/{id}/deliveries': {
    parameters: [idParam],
    get: {
      tags: ['Webhooks'],
      summary: 'List deliveries for an endpoint',
      description: 'Newest first. Failed deliveries include the last error and HTTP status.',
      security: keySecurity,
      parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } }],
      responses: {
        200: { description: 'Deliveries', content: json(envelope({ type: 'array', items: ref('WebhookDelivery') })) },
        404: errorResponse('Endpoint not found'),
      },
    },
  },
};
