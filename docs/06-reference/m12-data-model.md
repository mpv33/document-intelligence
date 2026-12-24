# M12 · Data Model

[← M11 · Web App & Workspace](../05-integrations-and-web/m11-web-workspace.md) · [Guide index](../README.md) · [M13 · API Reference →](./m13-api-reference.md)

| | |
|---|---|
| **Owns** | Every MongoDB collection, its owner module, its indexes, and how records reference each other |
| **Source** | `apps/api/src/modules/*/*.mongo-repository.ts` (each defines its collection and `ensureIndexes()`), `packages/shared-types` (record types) |

Records reference each other by ID fields (`orgId`, `documentId`, `keyId`), not by database joins. IDs are prefixed UUIDs (`usr_`, `org_`, `doc_`, `job_`, `fld_`, `aud_`, `key_`, `evt_`), so an ID tells you its type in logs. Indexes are created at startup by `ensureIndexes()` on each repository.

## Data model at a glance (MongoDB)

| Collection | Owner module | Key fields / indexes |
|---|---|---|
| `Document` | documents | `id`, `orgId`, `checksum` (dedupe), `status`, `result` (the `NormalizedDocument`) |
| GridFS `originals` | documents | Original file bytes, keyed by document ID |
| `Job` | jobs | `documentId`, `status`, `attempts`, `runAt`, `lockedUntil`, `lastError` |
| `FieldRun` | fields | `documentId`, `orgId`, `prompt`, `fields`, `values` (with `confidence`, `review`) |
| `AiAuditRun` | ai-audits | `documentId`, `orgId`, `checks`, `findings` (with `computed`, `review`), `outcome` |
| `SavedPrompt` | saved-prompts | `orgId`, `kind`, `name`, `text` |
| `users`, `organizations`, `org_memberships`, `org_invites`, `revoked_sessions` | accounts | Unique email; unique (orgId, userId); TTL on revoked sessions |
| `api_keys`, `api_key_usage` | developer | Unique `hash`; usage per (keyId, day) |
| `webhook_endpoints`, `webhook_deliveries` | webhooks | Endpoint secret, delivery attempts and responses |
| `AiExecution` | ai | Write-only log of every model call: `documentIds`, `operation`, `promptName@promptVersion`, `model`, `status`, `attempts`, `usage`; indexed by `createdAt` and `documentIds` |
| `ai_usage` | ai | Daily AI call count per organization (`_id` = `orgId:YYYY-MM-DD`, `calls`); TTL index removes days older than 35 |

## LLD · Data model (ER)

MongoDB collections and how they reference each other (by ID field, not by database joins).

```mermaid
erDiagram
    organizations ||--o{ org_memberships : has
    users ||--o{ org_memberships : joins
    organizations ||--o{ org_invites : issues
    organizations ||--o{ api_keys : owns
    api_keys ||--o{ api_key_usage : "counted per day"
    organizations ||--o{ Document : owns
    users ||--o{ Document : uploads
    Document ||--|| GRIDFS_originals : "original bytes"
    Document ||--o{ Job : "processed by"
    Document ||--o{ FieldRun : "has runs"
    Document ||--o{ AiAuditRun : "has audits"
    organizations ||--o{ SavedPrompt : saves
    organizations ||--o{ webhook_endpoints : registers
    webhook_endpoints ||--o{ webhook_deliveries : logs

    users {
        string id PK "usr_uuid"
        string email UK
        string name
        string passwordHash "scrypt salt:hash"
    }
    organizations {
        string id PK "org_uuid"
        string name
        string slug
    }
    org_memberships {
        string id PK
        string orgId FK
        string userId FK
        string role "org_admin or developer"
    }
    org_invites {
        string id PK "inv_uuid"
        string orgId FK
        string email
        string role
        string token UK
        date acceptedAt
    }
    revoked_sessions {
        string jti UK
        date expiresAt "TTL index"
    }
    api_keys {
        string id PK "key_uuid"
        string orgId FK
        string name
        string prefix
        string hash UK "sha256"
        string scopes "read write admin"
        date lastUsedAt
        date revokedAt
        string rotatedFromId
    }
    api_key_usage {
        string keyId FK
        string day
        int requests
        int reads
        int writes
        int errors
    }
    Document {
        string id PK "doc_uuid"
        string orgId FK
        string uploadedBy FK
        string filename
        string mimeType
        int sizeBytes
        string checksum "sha256, dedupe"
        string status
        object result "NormalizedDocument"
    }
    GRIDFS_originals {
        string filename "document id"
        binary chunks
    }
    Job {
        string id PK "job_uuid"
        string documentId FK
        string status
        int attempts
        int maxAttempts
        date runAt
        date lockedUntil "lease"
        object lastError
    }
    FieldRun {
        string id PK "fld_uuid"
        string documentId FK
        string orgId FK
        string prompt
        object fields
        object values "value confidence evidenceIds review"
        string model
        string promptVersion
        boolean contextTrimmed
    }
    AiAuditRun {
        string id PK "aud_uuid"
        string documentId FK
        string orgId FK
        string instructions
        string templateId
        object checks
        object findings "result computed review"
        string outcome
        string summary
    }
    SavedPrompt {
        string id PK
        string orgId FK
        string kind "fields or audit"
        string name
        string text
    }
    webhook_endpoints {
        string id PK
        string orgId FK
        string url
        string secret
        string events
    }
    webhook_deliveries {
        string id PK
        string endpointId FK
        string eventType
        int attempts
        int statusCode
        string status
    }
```

---

[← M11 · Web App & Workspace](../05-integrations-and-web/m11-web-workspace.md) · [Guide index](../README.md) · [M13 · API Reference →](./m13-api-reference.md)
