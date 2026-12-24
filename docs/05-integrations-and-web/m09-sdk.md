# M9 · TypeScript SDK

[← M8 · Events & Webhooks](./m08-events-webhooks.md) · [Guide index](../README.md) · [M10 · MCP Server →](./m10-mcp.md)

| | |
|---|---|
| **Owns** | The typed client developers use instead of raw HTTP: auth headers, envelope unwrapping, typed errors, retries, polling, webhook verification |
| **Source** | `packages/sdk/src/client.ts` (package name `document-intelligence-sdk`) |
| **Authenticates with** | An API key from [M3](../02-auth-and-access/m03-api-keys-access-control.md) |
| **Used by** | Customer backends, [M10 MCP](./m10-mcp.md) (every MCP tool is one SDK call) |

## The TypeScript SDK (`packages/sdk`)

`new DocumentIntelligenceClient({ baseUrl, apiKey })` exposes resource groups: `documents`, `jobs`, `audits`, `developer`, `webhooks` (plus the older `ai`, `audit`, `agents`).

How `send()` works (`src/client.ts`):

1. Builds the URL and query string; sends `Authorization: Bearer <apiKey>` (or `X-Admin-Token` for admin calls).
2. Sends JSON bodies or `FormData` for uploads, with a 60-second timeout.
3. Unwraps the `{ success, data }` envelope. On failure it throws `DocumentIntelligenceError(message, status, code, details)`.
4. **Retry policy:** `429` is always retried (a rate-limited request never ran), honoring `Retry-After`. `5xx` and network errors are retried **only for GET**, because retrying a POST could create a duplicate. Default 2 retries with exponential backoff from 300 ms.

Main methods for the current flow:

```ts
const doc = await di.documents.upload(file, 'resume.pdf');
await di.documents.waitForDocument(doc.id);                // polls until completed / partial / failed
const raw = await di.documents.result(doc.id);              // NormalizedDocument
const tips = await di.documents.suggestions(doc.id);
const run = await di.documents.fields(doc.id, 'candidate name, years of experience, expected salary');
await di.documents.reviewField(doc.id, run.id, 'noticePeriod', { status: 'approved' });
const audit = await di.audits.run(doc.id, { instructions: 'Total experience is at least 5 years' });
await di.audits.review(audit.id, audit.findings[0].id, { status: 'accepted' });
```

## Retry decision

```mermaid
flowchart TD
    call(["SDK request"]) --> send["fetch with 60 s timeout"]
    send --> net{"Network error?"}
    net -->|yes| g1{"GET and retries left?"}
    g1 -->|yes| wait1["wait 300 ms x 2^attempt"] --> send
    g1 -->|no| e0["throw NETWORK_ERROR"]
    net -->|no| ok{"2xx and success?"}
    ok -->|yes| data(["return data"])
    ok -->|no| r429{"429?"}
    r429 -->|"yes, retries left"| wait2["wait Retry-After<br/>or backoff"] --> send
    r429 -->|no| r5xx{"5xx and GET<br/>and retries left?"}
    r5xx -->|yes| wait1
    r5xx -->|no| err["throw DocumentIntelligenceError<br/>message, status, code, details"]
```

---

[← M8 · Events & Webhooks](./m08-events-webhooks.md) · [Guide index](../README.md) · [M10 · MCP Server →](./m10-mcp.md)
