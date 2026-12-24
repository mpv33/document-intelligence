# M8 · Events & Webhooks

[← M7 · AI Audit](../04-ai-and-audit/m07-ai-audit.md) · [Guide index](../README.md) · [M9 · TypeScript SDK →](./m09-sdk.md)

| | |
|---|---|
| **Owns** | The in-process event bus, webhook endpoints, signed delivery, retries, delivery log, SSRF protection |
| **Source** | `apps/api/src/core/event-bus.ts`, `apps/api/src/modules/webhooks/*`, `packages/webhook-engine/src/` (`signature.ts`, `url-policy.ts`) |
| **Endpoints** | `GET /webhooks/events`, `GET/POST /webhooks`, `DELETE /webhooks/:id`, `POST /webhooks/:id/test`, `GET /webhooks/:id/deliveries` |
| **Collections** | `webhook_endpoints`, `webhook_deliveries` |
| **Fed by** | [M4](../03-documents-and-extraction/m04-documents-jobs.md) (`document.processed`, `document.failed`) |

## Events and webhooks

- `core/event-bus.ts`: an in-process `EventBus`. Services call `publish(type, data)` after saving state; listeners run on `setImmediate`, so a slow webhook never delays a response or a job.
- Published today: `document.processed` and `document.failed` (from `DocumentsService`), plus `webhook.test` from `POST /webhooks/:id/test`. Field and AI audit runs don't publish an event yet.
- `WebhookService` subscribes to the bus and delivers to registered endpoints:
  - **Signature:** header `DI-Signature: t=<unix seconds>,v1=<HMAC-SHA256(secret, "<t>.<raw body>")>` (`packages/webhook-engine/src/signature.ts`). Including the timestamp in the signed string blocks replays with another body or after the tolerance window. The SDK ships `verifyWebhookSignature`.
  - **SSRF policy:** only http(s), no credentials in the URL, and no loopback or private-network targets (`webhookAllowPrivateNetworks: false`).
  - **Retries:** up to 5 attempts with backoff from 2 s, 10 s timeout each, and a delivery log per endpoint.
- **Serverless limitation:** retry timers need a long-lived process, so on Vercel only the first attempt is delivered (noted in `api/index.ts`).

## Endpoint management

| Route | Behavior |
|---|---|
| `POST /webhooks` | Body `{ url, events? }` (defaults to `['*']`). The URL must pass the SSRF policy. Returns the signing `secret` once. |
| `GET /webhooks` | Lists endpoints; secrets are never returned. |
| `POST /webhooks/:id/test` | Sends a signed `webhook.test` event and returns the first attempt. |
| `GET /webhooks/:id/deliveries` | Recent attempts with status codes, for debugging a receiver. |
| `DELETE /webhooks/:id` | Removes the endpoint. |

## LLD · Webhook delivery

```mermaid
sequenceDiagram
    autonumber
    participant S as DocumentsService
    participant B as EventBus
    participant WS as WebhookService
    participant DB as webhook_endpoints / deliveries
    participant R as Customer endpoint

    S->>B: publish("document.processed", {documentId, status})
    B-->>S: returns immediately
    B->>WS: listener on setImmediate
    WS->>DB: endpoints subscribed to this event type
    loop each endpoint
        WS->>WS: URL policy check (http/s, no private network)
        WS->>WS: body = JSON event, t = now<br/>DI-Signature: t=..., v1=HMAC_SHA256(secret, t.body)
        WS->>R: POST body (10 s timeout)
        alt 2xx
            WS->>DB: delivery succeeded
        else error or timeout
            WS->>DB: delivery attempt failed
            WS->>WS: retry with backoff from 2 s, up to 5 attempts
        end
    end
    R->>R: verifyWebhookSignature(secret, rawBody, header)
```

---

[← M7 · AI Audit](../04-ai-and-audit/m07-ai-audit.md) · [Guide index](../README.md) · [M9 · TypeScript SDK →](./m09-sdk.md)
