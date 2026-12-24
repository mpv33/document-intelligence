# Document Intelligence

Turn PDFs, DOCX files, and images into structured, evidence-backed JSON.

**Live Demo:** [document-intelligence-m.vercel.app](https://document-intelligence-m.vercel.app/)

---

## Current Flow & Core Capabilities

```text
Upload (PDF, DOCX, image)
  → 8-stage async extraction pipeline (MongoDB job queue + GridFS)
  → 1. Raw JSON        GET  /api/v1/documents/:id/result
  → 2. Suggestions     GET  /api/v1/documents/:id/suggestions
  → 3. Custom fields   POST /api/v1/documents/:id/fields  → < 85% confidence flagged for human approval
  → 4. AI audit        POST /api/v1/documents/:id/audits  → deterministic code math/dates + finding review
  → 5. Integrate       TypeScript SDK, signed webhooks, and 7-tool MCP server (/api/v1/mcp or stdio)
```

- **Document extraction & integrity:** Multi-format ingestion (PDF, DOCX, PNG, JPEG, WebP, TIFF, GIF) with magic-byte detection, automatic Tesseract.js OCR for scanned pages, layout/table extraction, page-level evidence references (`ev_…`), MongoDB GridFS storage, SHA-256 deduplication, and on-demand verification (`GET /documents/:id/verify`).
- **Raw extraction JSON:** `GET /api/v1/documents/:id/result` returns the full `NormalizedDocument` (pages, blocks, tables, evidence, timings) with no LLM involved.
- **Custom fields by prompt + human approval gate:** `POST /api/v1/documents/:id/fields` accepts a plain-language `prompt`. The LLM interprets typed fields and answers strictly from the extracted JSON with `evidenceIds` and a `confidence` score (`null` + reason when missing). Values below `0.85`, unscored, or `null` are flagged for human review (`PATCH /documents/:id/fields/:runId/values/:fieldName` with `approved`, `edited`, or `rejected`).
- **AI suggestions & saved prompts:** `GET /api/v1/documents/:id/suggestions` detects the document type and suggests tailored field and audit prompts. Reusable prompts are stored via `/api/v1/saved-prompts`.
- **AI-powered audit:** `POST /api/v1/documents/:id/audits` accepts plain-language `instructions` or a starter `templateId`. The LLM builds a checklist, while numeric totals and date comparisons are computed deterministically by code. Reviewers accept or dismiss findings via `PATCH /audits/:runId/findings/:findingId`, recalculating the overall outcome (`passed`, `needs_review`, `failed`).
- **Multi-tenant security & developer platform:** Email/password auth with `HttpOnly` `SameSite=Strict` session cookies, organization isolation across documents/runs/keys, scoped API keys (`dik_live_…` with `read`/`write`/`admin` scopes and rate limiting), HMAC-SHA256 signed webhooks, TypeScript SDK (`packages/sdk`), and a 7-tool MCP server (`upload_document`, `list_documents`, `get_document`, `get_document_result`, `extract_fields`, `run_audit`, `get_audit`).
- **Web routes:** `/` (landing), `/demo` (no-login interactive workspace on a sample HR resume PDF), `/workspace` (org workspace), `/developers` (API/SDK/MCP overview & industry use cases), `/developer` (Developer Console), `/docs` (developer docs), and `/api/v1/docs` (Swagger UI).

---

## Architecture

```text
├── apps/
│   ├── web/                      # React 18 + Vite + Tailwind CSS (Workspace + /developer console)
│   ├── api/                      # Express 5 + MongoDB Atlas (modular backend)
│   │   └── src/
│   │       ├── container.ts      # Composition root (Mongo, repositories, services)
│   │       ├── config/           # Non-secret settings (secrets live in .env)
│   │       ├── core/             # Database, HTTP errors, Zod validation, logger, event bus
│   │       ├── middleware/       # Auth, rate limiting, request logging, error handling
│   │       ├── modules/          # accounts, admin, documents, jobs, ai, audit, agents, developer, webhooks
│   │       └── openapi/          # Modular Swagger/OpenAPI: one file per resource group
│   └── mcp-server/               # MCP stdio server for AI assistants
├── api/
│   └── index.ts                  # Vercel serverless entrypoint for Express API
├── packages/
│   ├── shared-types/             # Shared TypeScript contracts
│   ├── evidence-engine/          # Shared evidence tracking & ID filtering (used by M1, M3, M4)
│   ├── document-engine/          # Modular pipeline (parsers, ocr, layout, normalization)
│   ├── ai-engine/                # Providers, prompts, Zod schemas, grounded AI operations
│   ├── audit-engine/             # Rules, config validation & versioning, findings, review
│   ├── agent-engine/             # Specialist agents, tool registry, workflow runner & checkpoints
│   ├── webhook-engine/           # HMAC-SHA256 signing/verification and SSRF URL policy
│   └── sdk/                      # Typed TypeScript client (document-intelligence-sdk)
├── tests/                        # Unit, engine, API, SDK, and MCP tests (Vitest)
└── docs/
    ├── README.md                 # Technical guide index (start here)
    ├── 01-architecture/          # M1 platform architecture
    ├── 02-auth-and-access/       # M2 auth & accounts, M3 API keys & tenancy
    ├── 03-documents-and-extraction/  # M4 documents & jobs, M5 extraction engine
    ├── 04-ai-and-audit/          # M6 AI engine & custom fields, M7 AI audit
    ├── 05-integrations-and-web/  # M8 webhooks, M9 SDK, M10 MCP, M11 workspace
    └── 06-reference/             # M12 data model, M13 API, M14 ops, M15 decisions
```

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js, Express 5, Multer, MongoDB Atlas (GridFS)
- **Document Engine:** `pdfjs-dist`, `mammoth`, `sharp`, `@napi-rs/canvas`, `tesseract.js`, `file-type`
- **AI:** OpenAI Agents SDK (`@openai/agents`) behind a provider adapter, with Zod-validated outputs
- **Testing & Tooling:** Vitest, npm workspaces, Vercel

---

## Quick Start

1. Copy the environment template and set your MongoDB Atlas URI:
   ```bash
   cp apps/api/.env.example apps/api/.env
   ```
2. Install, build packages, and start both servers:
   ```bash
   npm run setup
   npm run dev
   ```

- **Web:** `http://localhost:5173` (Interactive demo at `/demo`, Workspace at `/workspace`, Developers at `/developers`, Console at `/developer`)
- **API health:** `http://localhost:3001/api/v1/health`
- **Swagger UI:** `http://localhost:3001/api/v1/docs`

Optional: add `OPENAI_API_KEY` to `apps/api/.env` to use the live model (otherwise AI runs on a deterministic mock). Set `PLATFORM_SUPER_ADMIN_KEY` in `apps/api/.env` to enable the platform super admin view (`/developer`, Super admin tab) and `/api/v1/admin/*`. Other platform settings live in `apps/api/src/config/index.ts`.

---

## Commands

| Command | Description |
|---|---|
| `npm run setup` | Install dependencies and build workspace packages |
| `npm run dev` | Start API (`:3001`) and web (`:5173`) together |
| `npm run dev:api` / `dev:web` | Start only the API or web app |
| `npm test` | Build packages and run all Vitest suites |
| `npm run build` | Production build of packages, API, and web |
| `npm start` | Run the compiled API |

---

## API Reference

Base path: `/api/v1`. Interactive docs: [`/api/v1/docs`](https://document-intelligence-m.vercel.app/api/v1/docs) (Swagger UI) · raw spec: [`/api/v1/openapi.json`](https://document-intelligence-m.vercel.app/api/v1/openapi.json).

### Typical workflow

1. **Upload:** `POST /documents` with a `file` field (≤ 5 MB). The API stores the original and queues a job.
2. **Track:** poll `GET /jobs?documentId={id}` or `GET /documents/{id}` until `status` is `completed`, `partial`, or `failed`. Retry failed jobs with `POST /jobs/{id}/retry`.
3. **Read:** `GET /documents/{id}/result` returns the `NormalizedDocument` (pages, tables, `ev_…` evidence IDs). Use `/file` to preview or download the original and `/verify` to check its SHA-256.
4. **Custom fields:** `POST /documents/{id}/fields` with a plain-language `prompt`. **AI audit:** `POST /documents/{id}/audits` with `instructions` or a `templateId`, then review findings with `PATCH /audits/{runId}/findings/{findingId}`.
   Earlier endpoints remain available: `/ai/documents/{id}/{classify,extract,summarize,qa,analyze}`, `/ai/compare`, and rule-based audits below.
5. **AI log:** `GET /ai/executions` lists every AI run with model, prompt version, latency, and tokens.
6. **Configure an audit:** copy a template from `GET /audit/templates` into `POST /audit/configs`. Each `PUT /audit/configs/{id}` saves a new version.
7. **Run the audit:** `POST /audit/runs` with `documentId` and `configId` returns findings, rule results, and an outcome.
8. **Review:** `PATCH /audit/runs/{id}/findings/{findingId}` to confirm, dismiss, or resolve a finding. `GET /audit/runs?documentId={id}` lists the history.

```bash
API=http://localhost:3001/api/v1
KEY="Authorization: Bearer $DI_API_KEY"
curl -H "$KEY" -F file=@resume.pdf $API/documents              # 1. upload
curl -H "$KEY" "$API/jobs?documentId=<id>"                     # 2. track
curl -H "$KEY" $API/documents/<id>/result                      # 3. raw JSON
curl -X POST -H "$KEY" -H "Content-Type: application/json" \
     -d '{"prompt":"candidate name, years of experience, expected salary, notice period"}' \
     $API/documents/<id>/fields                                # 4. custom fields
curl -X POST -H "$KEY" -H "Content-Type: application/json" \
     -d '{"instructions":"Total experience is at least 5 years\nSalary is within $165,000 budget"}' \
     $API/documents/<id>/audits                                # 5. AI audit
```

### Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check and upload limit |
| `POST` | `/auth/signup` · `/auth/login` · `/auth/logout` | Self-service account sign-up, sign-in, and sign-out (HttpOnly, SameSite=Strict session cookie; logout revokes the token) |
| `GET` / `POST` | `/auth/me` · `/auth/switch-org` | Inspect current session or switch active organization |
| `GET` / `POST` / `DELETE` | `/orgs/current/members` · `/orgs/current/invites` | List org members, invite teammates, or remove a member (`org_admin`) |
| `POST` | `/auth/admin/login` | Platform super admin sign-in with `PLATFORM_SUPER_ADMIN_KEY` (sets a session cookie) |
| `GET` | `/admin/overview` | Platform-wide orgs, members, users, uploads, and usage (super admin) |
| `POST` | `/documents` | Upload a file (`multipart/form-data`, field `file`). Deduplicates by SHA-256. |
| `GET` | `/documents` | List documents (newest first) |
| `GET` | `/documents/:id` | Get document status and metadata |
| `GET` | `/documents/:id/result` | Get the `NormalizedDocument` JSON (`409` while processing) |
| `GET` | `/documents/:id/file` | Stream original file (`?download=1` forces download) |
| `GET` | `/documents/:id/verify` | Verify stored file SHA-256 against the processed checksum |
| `POST` | `/documents/:id/reprocess` | Queue another processing job (`202`) |
| `DELETE` | `/documents/:id` | Delete document record, result, stored original, and jobs |
| `GET` | `/documents/:id/suggestions` | AI-detected document type plus field and audit prompt suggestions for this document |
| `POST` / `GET` | `/documents/:id/fields` | Extract custom fields from a `prompt` (values carry `confidence`, `evidenceIds`, or a `reason`), or list runs |
| `PATCH` | `/documents/:id/fields/:runId/values/:fieldName` | Human approval: `approved`, `edited` (with `editedValue`), or `rejected` |
| `POST` / `GET` | `/documents/:id/audits` | Run an AI audit from `instructions` or a `templateId`, or list runs |
| `GET` | `/audits/:runId` | One AI audit run with checks, findings, and outcome |
| `PATCH` | `/audits/:runId/findings/:findingId` | Accept or dismiss an AI audit finding; the outcome is recalculated |
| `GET` / `POST` / `DELETE` | `/saved-prompts` | Saved field and audit prompts |
| `GET` | `/jobs` | List jobs (filter by `status`, `documentId`; paginated) |
| `GET` | `/jobs/:id` | Get job status, attempts, and last error |
| `POST` | `/jobs/:id/retry` | Retry a failed job (`202`) |
| `POST` | `/ai/documents/:id/{classify,extract,summarize,qa,analyze}` | Run an AI operation on a completed document |
| `POST` | `/ai/compare` | Compare 2–5 completed documents |
| `GET` | `/ai/executions` | List AI runs with model, prompt version, tokens, and status |
| `GET` | `/audit/templates` | Built-in audit config templates |
| `GET` / `POST` | `/audit/configs` | List or create audit configs |
| `GET` / `PUT` / `DELETE` | `/audit/configs/:id` | Read, update (new version), or delete a config |
| `GET` | `/audit/configs/:id/versions` | Config version history |
| `POST` / `GET` | `/audit/runs` | Run an audit, or list audit history (filter by `documentId`, `configId`) |
| `GET` | `/audit/runs/:id` | One audit run with findings and summary |
| `PATCH` | `/audit/runs/:id/findings/:findingId` | Review a finding (`confirmed`, `dismissed`, `resolved`, `open`) |
| `GET` | `/agents/workflows` | List built-in agent workflows |
| `POST` / `GET` | `/agents/runs` | Start an agent workflow run, or list runs (`?documentId=...`) |
| `GET` | `/agents/runs/:runId` | Get an agent run with step and tool-call traces |
| `POST` | `/agents/runs/:runId/approve` | Approve or reject a run paused at a human checkpoint |
| `POST` | `/agents/runs/:runId/cancel` | Cancel an active agent run |
| `GET` | `/me` | Inspect the current API key's identity and scopes |
| `GET` / `POST` | `/developer/keys` | List or create scoped API keys (admin) |
| `DELETE` / `POST` | `/developer/keys/:id` · `/:id/rotate` | Revoke or rotate an API key (admin) |
| `GET` | `/developer/usage` | Daily per-key request usage (admin) |
| `GET` | `/webhooks/events` | List subscribable platform event types |
| `GET` / `POST` / `DELETE` | `/webhooks` · `/webhooks/:id` | List, register (returns secret once), or delete webhook endpoints |
| `POST` / `GET` | `/webhooks/:id/test` · `/:id/deliveries` | Send a signed test event or inspect delivery history |
| `GET` | `/openapi.json` | OpenAPI 3.0 spec |
| `GET` | `/docs` | Swagger UI |

---

## Deployment (Vercel)

Both the web app and API deploy together via `vercel.json` and `api/index.ts`:

1. Import the repository in Vercel (leave **Root Directory** as `.`).
2. Add `MONGO_URI` (and optionally `OPENAI_API_KEY` and `PLATFORM_SUPER_ADMIN_KEY`) in **Project Settings → Environment Variables**.
3. Allow `0.0.0.0/0` in MongoDB Atlas **Network Access** and deploy.

---

## Documentation

- [Technical Guide](./docs/README.md) — platform developer guide, one module per file, with HLD/LLD diagrams
  - [M1 · Platform Architecture](./docs/01-architecture/m01-platform-architecture.md)
  - [M2 · Authentication, Sessions & Accounts](./docs/02-auth-and-access/m02-authentication-accounts.md)
  - [M3 · API Keys, Scopes, Rate Limiting & Tenancy](./docs/02-auth-and-access/m03-api-keys-access-control.md)
  - [M4 · Documents & Processing Jobs](./docs/03-documents-and-extraction/m04-documents-jobs.md)
  - [M5 · Document Extraction Engine](./docs/03-documents-and-extraction/m05-extraction-engine.md)
  - [M6 · AI Engine & Custom Fields](./docs/04-ai-and-audit/m06-ai-engine-custom-fields.md)
  - [M7 · AI Audit](./docs/04-ai-and-audit/m07-ai-audit.md)
  - [M8 · Events & Webhooks](./docs/05-integrations-and-web/m08-events-webhooks.md)
  - [M9 · TypeScript SDK](./docs/05-integrations-and-web/m09-sdk.md)
  - [M10 · MCP Server](./docs/05-integrations-and-web/m10-mcp.md)
  - [M11 · Web App & Workspace](./docs/05-integrations-and-web/m11-web-workspace.md)
  - [M12 · Data Model](./docs/06-reference/m12-data-model.md)
  - [M13 · API Reference](./docs/06-reference/m13-api-reference.md)
  - [M14 · Operations & Deployment](./docs/06-reference/m14-operations-deployment.md)
  - [M15 · Design Decisions & Interview Guide](./docs/06-reference/m15-design-decisions.md)