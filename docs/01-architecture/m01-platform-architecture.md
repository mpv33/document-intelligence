# M1 · Platform Architecture

[Guide index](../README.md) · [M2 · Authentication & Accounts →](../02-auth-and-access/m02-authentication-accounts.md)

| | |
|---|---|
| **Owns** | Monorepo layout, server startup, dependency wiring, the module pattern, request/response conventions |
| **Source** | `apps/api/src/{main.ts,app.ts,container.ts}`, `api/index.ts`, `apps/api/src/core/*`, `apps/api/src/middleware/error-handler.middleware.ts` |
| **Read next** | [M2](../02-auth-and-access/m02-authentication-accounts.md) for the auth gate every request passes through |

## The big picture

One sentence version: **the browser, the SDK, and MCP all call the same REST API; one auth gate decides who the caller is and which organization they belong to; services do the work; MongoDB stores everything.**

### Monorepo layout (npm workspaces)

| Path | What it is |
|---|---|
| `apps/api` | Express 5 backend. All HTTP routes and business services. |
| `api/index.ts` | Vercel serverless entrypoint that boots the same Express app. |
| `apps/web` | React + Vite + Tailwind frontend (landing, workspace, demo, developer console, docs). |
| `apps/mcp-server` | MCP server (stdio). Also imported by the API for the hosted `/api/v1/mcp` endpoint. |
| `packages/document-engine` | The extraction pipeline. No HTTP, no database. |
| `packages/ai-engine` | LLM layer: providers, versioned prompts, Zod output schemas, custom fields, AI audit. |
| `packages/sdk` | Typed TypeScript client (`document-intelligence-sdk`). |
| `packages/shared-types` | TypeScript types shared by every package (the contracts). |
| `packages/webhook-engine` | HMAC webhook signing/verification and SSRF URL policy. |
| `packages/evidence-engine`, `audit-engine`, `agent-engine` | Evidence helpers; older rule-based audit and agent workflows (out of current scope, still in code). |

**Why split into packages?** The engines are pure libraries: they don't know about Express or MongoDB. That makes them easy to unit test and reusable from the API, the SDK tests, or a future worker service.

## HLD · System context

Who uses the system and which external services it depends on.

```mermaid
flowchart LR
    reviewer["Ops / HR / Finance reviewer<br/>(browser)"]
    developer["Developer<br/>(backend, scripts)"]
    assistant["AI assistant<br/>(Cursor, Claude Desktop)"]

    subgraph DI["Document Intelligence Platform"]
        web["Web app<br/>React SPA"]
        api["REST API<br/>/api/v1"]
    end

    mongo[("MongoDB Atlas<br/>collections + GridFS")]
    openai["OpenAI API<br/>(optional, mock fallback)"]
    receiver["Customer webhook endpoint"]

    reviewer -->|"upload, review, approve"| web
    web -->|"HTTPS + session cookie"| api
    developer -->|"HTTPS + API key (SDK / curl)"| api
    assistant -->|"MCP over HTTP or stdio + API key"| api
    api --> mongo
    api -->|"field + audit prompts"| openai
    api -->|"signed events"| receiver
```

## HLD · Deployment architecture

The production deployment is a single Vercel project. Local development runs the same code as long-lived processes.

```mermaid
flowchart TB
    subgraph Client["Clients"]
        browser["Browser"]
        sdk["SDK / curl"]
        mcpClient["MCP client"]
    end

    subgraph Vercel["Vercel project"]
        cdn["Static hosting<br/>apps/web/dist (SPA)"]
        fn["Serverless function api/index.ts<br/>Express app, 60 s, 1024 MB<br/>+ pdf.worker.mjs via includeFiles"]
    end

    subgraph Atlas["MongoDB Atlas"]
        db[("Database<br/>Document, Job, FieldRun, AiAuditRun,<br/>users, api_keys, ...")]
        gridfs[("GridFS bucket<br/>originals")]
    end

    openai["OpenAI"]

    browser -->|"GET /, /workspace, /demo"| cdn
    browser -->|"/api/v1/* (same origin)"| fn
    sdk -->|"/api/v1/*"| fn
    mcpClient -->|"/api/v1/mcp"| fn
    fn --> db
    fn --> gridfs
    fn --> openai

    subgraph Local["Local development"]
        vite["Vite dev server :5173<br/>proxies /api"]
        node["Node API :3001 (main.ts)<br/>+ background job worker, 500 ms poll"]
        stdio["MCP stdio server<br/>apps/mcp-server"]
    end
    vite --> node
    stdio -->|"HTTP + API key"| node
    node --> db
```

## HLD · Logical architecture (layers)

Each layer only calls the layer below it. The engines are pure libraries with no HTTP or database code.

```mermaid
flowchart TB
    subgraph L1["Client layer"]
        webapp["Web app"]
        sdkPkg["packages/sdk"]
        mcpPkg["apps/mcp-server<br/>7 tools built on the SDK"]
    end

    subgraph L2["API layer - apps/api"]
        mw["Middleware<br/>CORS, JSON, logger, auth gate, rate limit"]
        routes["Routers<br/>Zod validation, req.principal"]
        services["Services<br/>business rules, tenancy"]
        repos["Repositories<br/>interface + Mongo + in-memory"]
    end

    subgraph L3["Engine layer - packages/*"]
        docEngine["document-engine<br/>8-stage extraction"]
        aiEngine["ai-engine<br/>prompts, schemas, grounding, audit math"]
        hookEngine["webhook-engine<br/>HMAC signing, SSRF policy"]
        types["shared-types<br/>contracts"]
    end

    subgraph L4["Infrastructure"]
        mongoDb[("MongoDB + GridFS")]
        llm["LLM provider"]
    end

    webapp --> mw
    sdkPkg --> mw
    mcpPkg --> sdkPkg
    mw --> routes --> services --> repos --> mongoDb
    services --> docEngine
    services --> aiEngine --> llm
    services --> hookEngine
    docEngine -.-> types
    aiEngine -.-> types
```

## HLD · End-to-end flow

The main product flow, from upload to an audited, human-approved result.

```mermaid
flowchart LR
    A["Upload file<br/>PDF, DOCX, image, ..."] --> B["Dedupe + store original<br/>SHA-256, GridFS"]
    B --> C["Queue job"]
    C --> D["8-stage extraction<br/>parse, OCR, layout, evidence"]
    D --> E["Raw JSON<br/>NormalizedDocument"]
    E --> F["Custom fields<br/>prompt to typed values"]
    E --> G["AI audit<br/>checklist + findings"]
    F --> H{"confidence < 0.85<br/>or null?"}
    H -->|yes| I["Human review<br/>approve / edit / reject"]
    H -->|no| J["Accepted value"]
    G --> K{"outcome"}
    K -->|needs_review| L["Reviewer accepts<br/>or dismisses findings"]
    K -->|passed / failed| M["Decision"]
    I --> N["Downstream system<br/>via API, SDK, MCP, webhooks"]
    J --> N
    L --> N
    M --> N
```

## How the server starts

### Composition root: `apps/api/src/container.ts`

`createContainer()` is the only place where objects are created and wired together (manual dependency injection, no framework):

1. Connect to MongoDB (`core/database.ts`).
2. Create one repository per collection (`DocumentStore`, `JobStore`, `FieldRunStore`, …) and call `ensureIndexes()` on all of them in parallel.
3. Create the `EventBus` and subscribe the `WebhookService` to it.
4. Create services and pass their dependencies in through constructors:
   - `DocumentsService(documentRepo, GridFsFileStorage, jobRepo, { events: bus })`
   - `AiService(documents, aiExecutionRepo)`
   - `FieldsService(documents, ai, fieldRunRepo)`, `AiAuditService(documents, ai, aiAuditRunRepo)`
   - `ApiKeyService`, `AccountService(accountRepo, jwtSecret)`, `FixedWindowRateLimiter(120/min)`

**Interview point:** because every service receives its repositories through the constructor, tests swap in in-memory repositories (see `tests/api/*`) and never need a real database.

### App factory: `apps/api/src/app.ts`

`createApp(...)` builds the Express app in a fixed order:

```text
cors (credentials: true)
express.json({ limit: '1mb' })
requestLogger                      → one JSON log line per request
createPlatformAuth(...)            → THE auth gate, mounted on /api/v1 (M2)
/health, /openapi.json, /docs      → public
auth + admin routers               → /auth/*, /orgs/current/*, /admin/*
developer + webhooks routers       → /developer/*, /me, /webhooks/*
ALL /mcp                           → hosted MCP endpoint
fields, ai-audits, saved-prompts   → the core intelligence routes
/documents, /jobs                  → upload, results, processing jobs
/ai, /audit, /agents               → older routes, still mounted
notFoundHandler, errorHandler      → consistent error JSON
```

### Two entrypoints, same app

| Entrypoint | Used for | Difference |
|---|---|---|
| `apps/api/src/main.ts` | Local dev / a normal server | Calls `documents.startWorker()` so a background loop polls for jobs every 500 ms. Handles SIGINT/SIGTERM for clean shutdown. |
| `api/index.ts` | Vercel serverless | Builds the container once per warm instance (cached promise) and reuses the Mongo connection. No background loop, because the function freezes after responding (see [M4](../03-documents-and-extraction/m04-documents-jobs.md#the-job-worker-jobworker)). |

## The module pattern

Every feature folder in `apps/api/src/modules/<feature>/` has the same shape:

| File | Responsibility |
|---|---|
| `<name>.routes.ts` | HTTP only: validate input with Zod, read the caller from `req.principal`, call the service, send `{ success, data }`. |
| `<name>.service.ts` | Business rules. No Express objects. |
| `<name>.repository.ts` | An interface plus an in-memory implementation (used by tests). |
| `<name>.mongo-repository.ts` | The MongoDB implementation and its indexes. |

**Validation:** `core/validation.ts` → `parseOrThrow(schema, input)` turns a Zod failure into `400 VALIDATION_ERROR` with the failing fields in `details.issues`.

**Errors:** services throw `HttpError(status, code, message)` (`core/http-error.ts`). Express 5 forwards errors thrown from async handlers automatically, so routes don't need try/catch. `middleware/error-handler.middleware.ts` turns them into:

```json
{ "success": false, "error": { "code": "RESULT_NOT_READY", "message": "Processing has not completed yet.", "details": { "status": "processing" } } }
```

Multer upload errors become `413 FILE_TOO_LARGE` or `400 UPLOAD_ERROR`; anything unexpected becomes `500 INTERNAL_ERROR` and is logged.

## LLD · API module map

Routers (HTTP) call services (rules), which call repositories (storage). Each repository owns its MongoDB collections.

```mermaid
flowchart LR
    subgraph Routers
        rAuth["auth.routes<br/>/auth/*, /orgs/current/*"]
        rAdmin["admin.routes<br/>/admin/*"]
        rDev["developer.routes<br/>/developer/*, /me"]
        rHooks["webhook.routes<br/>/webhooks/*"]
        rMcp["mcp.routes<br/>ALL /mcp"]
        rDocs["documents.routes<br/>/documents/*"]
        rJobs["jobs.routes<br/>/jobs/*"]
        rFields["fields.routes<br/>/documents/:id/fields, /suggestions"]
        rAudits["ai-audit.routes<br/>/documents/:id/audits, /audits/*"]
        rSaved["saved-prompt.routes<br/>/saved-prompts"]
    end

    subgraph Services
        sAcc["AccountService"]
        sKeys["ApiKeyService"]
        sHooks["WebhookService"]
        sDocs["DocumentsService<br/>+ JobWorker"]
        sAi["AiService"]
        sFields["FieldsService"]
        sAudits["AiAuditService"]
        bus["EventBus"]
    end

    subgraph Repositories
        pAcc["AccountStore"]
        pKeys["ApiKeyStore"]
        pHooks["WebhookStore"]
        pDocs["DocumentStore"]
        pFiles["GridFsFileStorage"]
        pJobs["JobStore"]
        pFields["FieldRunStore"]
        pAudits["AiAuditRunStore"]
        pSaved["SavedPromptStore"]
    end

    rAuth --> sAcc --> pAcc
    rAdmin --> sAcc
    rDev --> sKeys --> pKeys
    rHooks --> sHooks --> pHooks
    rMcp -->|"SDK over HTTP"| rDocs
    rDocs --> sDocs
    rJobs --> sDocs
    sDocs --> pDocs
    sDocs --> pFiles
    sDocs --> pJobs
    sDocs -->|"document.processed / failed"| bus --> sHooks
    rFields --> sFields --> pFields
    sFields --> sDocs
    sFields --> sAi
    rAudits --> sAudits --> pAudits
    sAudits --> sDocs
    sAudits --> sAi
    rSaved --> pSaved
```

## LLD · Core classes

The main classes and their public methods. Every service receives its dependencies through the constructor (wired in `container.ts`).

```mermaid
classDiagram
    direction LR

    class DocumentsService {
        -engine DocumentEngine
        -worker JobWorker
        +startWorker(pollMs) void
        +ingest(file, orgId, userId) DocumentRecord
        +get(id, orgId) DocumentRecord
        +list(query, orgId) Page
        +reprocess(id) JobRecord
        +retryJob(jobId) JobRecord
        +processDocument(id) void
        +markDocumentFailed(id, error) void
        +delete(id) boolean
    }

    class JobWorker {
        -draining boolean
        +start(pollMs) void
        +stop() void
        +drain(max) number
        +runOnce() boolean
        -handleFailure(job, error) void
    }

    class JobProcessor {
        <<interface>>
        +processDocument(documentId) void
        +markDocumentFailed(documentId, error) void
    }

    class JobRepository {
        <<interface>>
        +create(job) void
        +claimNext(now, leaseUntil) JobRecord
        +update(id, patch) void
        +hasActiveForDocument(id) boolean
    }

    class FieldsService {
        -suggestionCache Map
        +run(documentId, prompt, caller) FieldRun
        +list(documentId, caller) FieldRun[]
        +reviewValue(documentId, runId, field, input, caller) FieldRun
        +suggest(documentId, caller) DocumentSuggestions
    }

    class AiAuditService {
        +templates() AiAuditTemplate[]
        +run(documentId, input, caller) AiAuditRun
        +list(documentId, caller) AiAuditRun[]
        +get(runId, caller) AiAuditRun
        +review(runId, findingId, decision, caller) AiAuditRun
    }

    class AiEngine {
        -provider AiProvider
        +interpretFields(doc, prompt) fields
        +answerFields(doc, fields) values
        +extractPromptFields(doc, prompt) PromptFieldsResult
        +runAudit(doc, instructions) AiAuditResult
        +suggestForDocument(doc) suggestions
        -execute(operation, prompt, schema) result
    }

    class AiProvider {
        <<interface>>
        +generate(request) response
    }
    class OpenAiAgentsProvider
    class MockAiProvider

    class AccountService {
        -jwtSecret string
        +signup(input) SessionResult
        +login(email, password) SessionResult
        +authenticateToken(token) principal
        +revokeSession(token) void
        +switchOrg(userId, orgId) SessionResult
        +invite(caller, email, role) InviteResult
    }

    class ApiKeyService {
        +create(input, scope) CreatedKey
        +authenticate(rawKey) ApiKeyRecord
        +list(orgId) ApiKeyRecord[]
        +revoke(id, orgId) ApiKeyRecord
        +rotate(id, orgId) CreatedKey
        +recordRequest(keyId, method, status) void
        +usage(days, orgId) Usage
    }

    class EventBus {
        -listeners Set
        +subscribe(listener) unsubscribe
        +publish(type, data) void
    }

    class WebhookService {
        +handleEvent(event) void
        +createEndpoint(input) endpoint
        +deliveries(endpointId) Delivery[]
    }

    DocumentsService ..|> JobProcessor
    DocumentsService *-- JobWorker
    JobWorker --> JobRepository
    JobWorker --> JobProcessor
    FieldsService --> DocumentsService
    FieldsService --> AiEngine
    AiAuditService --> DocumentsService
    AiAuditService --> AiEngine
    AiEngine --> AiProvider
    OpenAiAgentsProvider ..|> AiProvider
    MockAiProvider ..|> AiProvider
    DocumentsService --> EventBus
    EventBus --> WebhookService
```

`FieldsService` and `AiAuditService` reach the engine through a thin `AiService` wrapper; it's left out above to keep the diagram readable.

## Source tree

```text
Browser (apps/web · React + Vite + Tailwind)
   │  /api/v1/*   local: VITE_API_URL → :3001 · Vercel: same domain
   ▼
Express 5 API (apps/api)
   │  src/
   │   ├── main.ts           local server bootstrap (starts the job poll loop)
   │   ├── app.ts            Express app factory: middleware + route mounting
   │   ├── container.ts      composition root: Mongo connection, repositories, services
   │   ├── config/           non-secret settings; secrets come from .env
   │   ├── core/             database, http-error, validation (Zod → 400), logger, event-bus
   │   ├── middleware/       auth (keys, sessions, super admin), rate-limiter, request-logger, error-handler
   │   ├── openapi/          hand-written OpenAPI 3.0 spec, one file per resource group
   │   └── modules/<feature>/  <name>.routes.ts · <name>.service.ts
   │                           <name>.repository.ts (interface + in-memory) · <name>.mongo-repository.ts
   │        ├── accounts   /auth/*, /orgs/current/*: users, orgs, memberships, invites, session JWT
   │        ├── admin      /admin/*: platform super admin overview
   │        ├── documents  upload, results, files, verify, reprocess; GridFS bucket "originals"
   │        ├── jobs       list, get, retry; worker claims → runs → retries with backoff (collection "Job")
   │        ├── fields     custom fields by prompt, value review, suggestions (collection "FieldRun")        M6
   │        ├── ai-audits  AI audit runs, templates, finding review (collection "AiAuditRun")              M7
   │        ├── saved-prompts  reusable field prompts and audit instructions (collection "SavedPrompt")   M6
   │        ├── mcp        hosted MCP endpoint ALL /mcp (Streamable HTTP)                                  M10
   │        ├── developer  /developer/* & /me: API keys and usage (collections "api_keys", "api_key_usage")
   │        ├── webhooks   /webhooks/*: signed delivery with retries (collections "webhook_endpoints", "webhook_deliveries")
   │        ├── ai         legacy /ai/* operations and AiExecution log
   │        ├── audit      legacy /audit/*: configs (AuditConfig, AuditConfigVersion), runs (AuditRun)
   │        └── agents     legacy /agents/*: workflows, runs, approval (collection "agent_runs")
   ├── engine    packages/document-engine (depends on packages/shared-types)
   │              ├── src/parsers        file-type, pdfjs-dist, mammoth, sharp
   │              ├── src/ocr            tesseract.js
   │              ├── src/layout         lines → headings/lists/paragraphs, gap-based tables
   │              ├── src/evidence       ev_<uuid> refs with page/bbox locations
   │              └── src/normalization  NormalizedDocument, deriveStatus()
   ├── aiEngine  packages/ai-engine (depends on packages/shared-types)
   │              ├── src/providers      AiProvider, OpenAiAgentsProvider, MockAiProvider
   │              ├── src/prompts        PROMPT_REGISTRY (versioned) + context serializer
   │              ├── src/schemas        Zod v4 output schemas + evidence ID filter
   │              ├── src/raw-context.ts compact evidence-tagged JSON for prompts, 40k-char trimming
   │              ├── src/prompt-fields.ts  field naming and type coercion
   │              ├── src/ai-audit.ts    audit templates, code-computed comparisons, outcome rules
   │              └── src/engine.ts      custom fields, AI audit, suggestions (+ legacy classify, extract, …)
   ├── audit     packages/audit-engine (depends on packages/shared-types; no AI calls, no I/O)
   │              ├── src/rules          field resolution, value parsing, one evaluator per rule type
   │              ├── src/config         Zod config schema, rule versioning, templates
   │              ├── src/engine.ts      evaluateAudit(): rules → findings → summary
   │              └── src/summary.ts     outcome aggregation · src/review.ts  human review
   ├── agents    packages/agent-engine (specialist roles, ToolRegistry, builtin workflows, AgentWorkflowRunner)
   ├── webhooks  packages/webhook-engine (HMAC-SHA256 DI-Signature signing/verification, SSRF URL policy)
   ├── sdk       packages/sdk (document-intelligence-sdk: typed fetch client, retries, waitForDocument)
   └── mcp       apps/mcp-server (stdio MCP server built on the SDK; 7 tools, read-only mode; also served hosted at /api/v1/mcp)

Entrypoints: apps/api/src/main.ts (local server, starts the poll loop) · api/index.ts (Vercel function). Both build services through createContainer().
```

---

[Guide index](../README.md) · [M2 · Authentication & Accounts →](../02-auth-and-access/m02-authentication-accounts.md)
