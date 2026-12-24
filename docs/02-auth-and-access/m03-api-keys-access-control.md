# M3 · API Keys, Scopes, Rate Limiting & Tenancy

[← M2 · Authentication & Accounts](./m02-authentication-accounts.md) · [Guide index](../README.md) · [M4 · Documents & Jobs →](../03-documents-and-extraction/m04-documents-jobs.md)

| | |
|---|---|
| **Owns** | API key generation, hashing, scopes, rotation, revocation, usage metering; per-identity rate limiting; organization isolation |
| **Source** | `apps/api/src/modules/developer/*` (`api-key.service.ts`, `developer.routes.ts`, `api-key.mongo-repository.ts`), `apps/api/src/middleware/rate-limiter.ts`, `apps/api/src/core/tenancy.ts`, `apps/api/src/modules/documents/require-document.ts` |
| **Endpoints** | `GET/POST /developer/keys`, `DELETE /developer/keys/:id`, `POST /developer/keys/:id/rotate`, `GET /developer/usage`, `GET /me` |
| **Collections** | `api_keys`, `api_key_usage` |
| **Used by** | [M2](./m02-authentication-accounts.md) (auth gate), [M9 SDK](../05-integrations-and-web/m09-sdk.md), [M10 MCP](../05-integrations-and-web/m10-mcp.md) |

## API keys (module `developer`)

Files: `modules/developer/api-key.service.ts`, `developer.routes.ts`, `api-key.mongo-repository.ts`.

API keys are how the **SDK, MCP, and any backend** authenticate. A user creates them in the Developer console (`/developer`).

### Creating a key: `POST /developer/keys` (needs `admin` scope or a signed-in user)

```text
body { name, scopes: ['read' | 'write' | 'admin'] }
  key     = "dik_live_" + 32 random bytes (base64url)     → 256 bits of randomness
  stored  = { id: key_<uuid>, name, scopes, orgId, prefix: first 13 chars,
              hash: sha256(key), createdAt }
  return  { key, record }   ← the plaintext key is shown ONCE and never stored
```

**Why SHA-256 and not bcrypt here?** Unlike passwords, the key is 256 random bits, so brute force is impossible and a fast hash is enough. A fast hash also lets the gate look the key up directly by `hash` (unique index) on every request. The visible `prefix` lets users tell keys apart without exposing them.

### Using a key

Send `Authorization: Bearer dik_live_…` or `X-API-Key: dik_live_…`. The gate hashes it, finds the record, rejects it if `revokedAt` is set, attaches `{ kind: 'api_key', keyId, orgId, scopes }`, and updates `lastUsedAt` in the background.

### Lifecycle

| Route | Behavior |
|---|---|
| `GET /developer/keys` | Lists keys for your org (never the hash). |
| `DELETE /developer/keys/:id` | Sets `revokedAt`; the key fails on its next request. |
| `POST /developer/keys/:id/rotate` | Creates a new key with the same name and scopes (`rotatedFromId`), then revokes the old one. |
| `GET /developer/usage?days=30` | Daily request/read/write/error counts per key from `api_key_usage`. |
| `GET /me` | Lets any key check itself: `{ authenticated, kind, keyId, scopes }`. The stdio MCP server uses this at startup. |

All key operations take the caller's `orgId`, so one org can never list, revoke, or rotate another org's keys (`404 API_KEY_NOT_FOUND`).

## LLD · API key lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor D as Developer
    participant C as Developer console
    participant API as /developer routes
    participant K as ApiKeyService
    participant DB as api_keys / api_key_usage
    participant S as SDK / MCP / curl
    participant G as Auth gate

    D->>C: Create key (name, scopes)
    C->>API: POST /developer/keys (session, admin scope)
    API->>K: create({name, scopes}, {orgId})
    K->>K: key = dik_live_ + 32 random bytes
    K->>DB: insert {id, name, scopes, orgId, prefix, hash: sha256(key)}
    K-->>C: plaintext key (shown once) + record
    D->>S: configure DI_API_KEY

    S->>G: request with Authorization Bearer dik_live_...
    G->>K: authenticate(rawKey)
    K->>DB: findOne({hash: sha256(rawKey)})
    alt missing or revokedAt set
        G-->>S: 401 INVALID_API_KEY
    else valid
        K->>DB: touch lastUsedAt (background)
        G->>G: rate limit by keyId, check scope
        G-->>S: response
        G->>K: recordRequest(keyId, method, status)
        K->>DB: $inc daily counters
    end

    D->>C: Rotate key
    C->>API: POST /developer/keys/:id/rotate
    API->>K: rotate(id, orgId)
    K->>DB: insert new key (same name, scopes, rotatedFromId)
    K->>DB: set revokedAt on old key
    K-->>C: new plaintext key
```

## Rate limiting

`middleware/rate-limiter.ts` → `FixedWindowRateLimiter`: an in-memory `Map<identity, { start, count }>` with a 60-second window and a limit of 120 (`rateLimitPerMinute`). Old windows are swept once per minute.

**Trade-off to mention:** the counters live in one process. With several instances (or serverless), each instance counts separately; the upgrade path is Redis.

## Multi-tenancy: how organizations are isolated

The rule: **every read and write is filtered by the caller's organization.**

- `core/tenancy.ts` → `requestOrgId(req)` returns `principal.orgId`, or `undefined` for the super admin (who sees everything). `requestCaller(req)` adds `userId`.
- Routes pass that into services. `DocumentsService.get(id, orgId)` returns nothing when `doc.orgId !== orgId`, so the route answers **404, not 403**. That way a caller can't even learn that another org's document exists.
- `modules/documents/require-document.ts` → `requireExtractedDocument(documents, id, orgId)` is the shared guard for AI features: the document must belong to the org **and** have a result (`409 RESULT_NOT_READY` otherwise).
- Field runs, audit runs, and saved prompts store `orgId` and are filtered by it; audit runs fetched by ID are checked against the caller's org too.
- API keys carry the `orgId` they were created in, so SDK and MCP calls are scoped exactly like the workspace.

---

[← M2 · Authentication & Accounts](./m02-authentication-accounts.md) · [Guide index](../README.md) · [M4 · Documents & Jobs →](../03-documents-and-extraction/m04-documents-jobs.md)
