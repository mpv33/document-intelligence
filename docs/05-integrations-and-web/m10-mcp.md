# M10 · MCP Server

[← M9 · TypeScript SDK](./m09-sdk.md) · [Guide index](../README.md) · [M11 · Web App & Workspace →](./m11-web-workspace.md)

| | |
|---|---|
| **Owns** | Exposing the platform to AI assistants (Cursor, Claude Desktop) as 7 MCP tools, hosted over HTTP and locally over stdio |
| **Source** | `apps/mcp-server/src/` (`server.ts`, `tools.ts`, `index.ts`), `apps/api/src/modules/mcp/mcp.routes.ts` |
| **Endpoints** | `ALL /api/v1/mcp` (hosted, Streamable HTTP) |
| **Depends on** | [M9 SDK](./m09-sdk.md) for every tool call, [M3](../02-auth-and-access/m03-api-keys-access-control.md) for key scopes |

## MCP: letting AI assistants use the API

MCP (Model Context Protocol) lets assistants like Cursor or Claude Desktop call tools. The server is **a thin layer over the SDK**: each tool is one SDK call.

**The 7 tools** (`apps/mcp-server/src/tools.ts`):

| Tool | Scope | SDK call |
|---|---|---|
| `list_documents` | read | `documents.list()` |
| `get_document` | read | `documents.get()` |
| `get_document_result` | read | `documents.result()` |
| `get_audit` | read | `audits.get()` |
| `upload_document` | write | `documents.upload()` |
| `extract_fields` | write | `documents.fields()` |
| `run_audit` | write | `audits.run()` |

`createMcpServer({ apiUrl, apiKey, readOnly })` (`server.ts`) registers `tools/list` and `tools/call` handlers. In read-only mode the write tools are hidden entirely. Errors come back as MCP tool errors (`CODE (HTTP status): message`), and large results are capped at 200,000 characters.

### Two ways to run it

**Hosted:** `ALL /api/v1/mcp` (`apps/api/src/modules/mcp/mcp.routes.ts`)

```json
{ "url": "https://<host>/api/v1/mcp", "headers": { "Authorization": "Bearer dik_live_…" } }
```

- Requires an **API key** (a browser session is rejected with `401 API_KEY_REQUIRED`).
- A key without `write` gets read-only tools; `?readOnly=true` can narrow a key further but never widens it.
- **Stateless:** each HTTP request creates a fresh MCP server and Streamable HTTP transport, which fits serverless.
- **Key design point:** the tools call the REST API *again* over HTTP, at the API's own URL, with the caller's key. Every tool call therefore passes through the same auth gate, scope check, rate limit, org isolation, and usage metering as a direct API call. There's no second permission system to keep in sync.

**Local stdio:** `apps/mcp-server/src/index.ts`

```bash
DI_API_KEY=dik_live_… DI_API_URL=http://localhost:3001/api/v1 node apps/mcp-server/dist/index.js
```

At startup it calls `GET /me` to validate the key and read its scopes, then serves over stdin/stdout. `DI_MCP_READ_ONLY=true` hides write tools.

## LLD · Hosted MCP tool call

The MCP layer has no permission logic of its own: each tool call becomes a normal REST request with the caller's key.

```mermaid
sequenceDiagram
    autonumber
    participant AI as AI assistant (MCP client)
    participant G as Auth gate
    participant H as mcp.routes handler
    participant M as MCP Server (per request)
    participant SDK as SDK client
    participant API as REST routes (same app)

    AI->>G: POST /api/v1/mcp tools/call extract_fields (Bearer dik_...)
    G->>G: authenticate key, require read scope
    G->>H: req.principal = api_key
    H->>H: readOnly = key lacks write OR ?readOnly=true
    H->>M: createMcpServer({apiUrl: self, apiKey, readOnly})
    H->>M: connect StreamableHTTPServerTransport (stateless)
    M->>M: tool visible? (write tools hidden in read-only)
    M->>SDK: documents.fields(documentId, prompt)
    SDK->>G: POST /api/v1/documents/:id/fields (same key)
    G->>G: auth, write scope, rate limit, usage metering
    G->>API: next()
    API-->>SDK: {success, data: FieldRun}
    SDK-->>M: FieldRun
    M-->>AI: tool result (JSON text, capped at 200k chars)
    H->>M: close on response end
```

Local stdio mode is the same server class, started by `apps/mcp-server/src/index.ts`. It validates the key once with `GET /me` and talks to the client over stdin/stdout.

---

[← M9 · TypeScript SDK](./m09-sdk.md) · [Guide index](../README.md) · [M11 · Web App & Workspace →](./m11-web-workspace.md)
