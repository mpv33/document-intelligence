# Document Intelligence

Turn PDFs, DOCX files, and images into structured, evidence-backed JSON.

**Live Demo:** [document-intelligence-m.vercel.app](https://document-intelligence-m.vercel.app/)

---

## Features (Milestone 1 — Document Core)

- **Multi-format ingestion:** PDF, DOCX, PNG, JPEG, WebP, TIFF, and GIF with magic-byte detection and size validation.
- **Text, layout & tables:** Extracts embedded text, metadata, headings/lists/paragraphs, and structured tables.
- **Automatic OCR:** Detects scanned or image-based pages and runs Tesseract.js OCR automatically.
- **Evidence tracking:** Every block, table, and page links back to source-location evidence (`ev_<uuid>`).
- **Original storage & integrity:** Stores original uploads in MongoDB GridFS, serves them inline in the browser, deduplicates by SHA-256, and verifies file integrity on demand.
- **Interactive workspace:** Upload documents, inspect pages/text/tables/evidence/JSON, open originals, and verify checksums.

## Features (Milestone 2 — Document Intelligence API)

- **Background processing:** every upload becomes a tracked job, with retries and exponential backoff.
- **Reliable failures:** infrastructure errors retry automatically; missing files fail at once; failed jobs can be retried by hand.
- **Reprocess on demand:** re-run any document without re-uploading.
- **Validated API:** Zod validation with clear `VALIDATION_ERROR` details, pagination, and filters.
- **Documented API:** modular OpenAPI 3.0 spec at `/api/v1/openapi.json` and Swagger UI at [`/api/v1/docs`](https://document-intelligence-m.vercel.app/api/v1/docs), grouped into System, Documents, Jobs, and Generative AI tags with a step-by-step workflow overview.

---

## Features (Milestone 3 — Generative AI Engine)

- **Grounded AI operations:** classify, extract fields from your own schema, summarize, ask questions, compare 2–5 documents, and analyze, all on the normalized document.
- **Evidence-linked answers:** every statement cites `ev_…` records. Invented IDs are dropped, and each statement is labeled as stated in the document or inferred.
- **Swappable providers:** OpenAI Agents SDK behind a provider adapter, with a deterministic mock that runs without an API key.
- **Audit trail:** every run is logged with model, prompt version, tokens, and attempts.

---

## Features (Milestone 4 — Configurable Audit Engine)

- **Audits without code:** define fields to extract and rules to run as JSON, or start from built-in templates (document quality, invoice, contract).
- **Deterministic rules:** required fields, completeness, cross-field comparisons, numeric and date ranges, and text patterns, with conditions and thresholds. Same input gives the same result.
- **AI-assisted checks:** `ai_anomaly` rules ask the model to flag anomalies. AI findings are labeled `ai`, while rule findings are labeled `rule`.
- **Evidence-linked findings:** every finding has a severity, an explanation, evidence IDs, and a review status. Outcomes are `passed`, `passed_with_findings`, `incomplete`, or `failed`.
- **Human review and history:** confirm, dismiss, or resolve findings with a note. Configs are versioned, rule versions track changes, and every run keeps the exact config it used.

---

## Features (Milestone 5 — Agentic AI Engine)

- **Multi-step agent workflows:** orchestrate 7 specialist agent roles across sequential, parallel, conditional, and human-approval checkpoint steps (`packages/agent-engine`).
- **Controlled tool registry:** every tool call (`get_document`, `classify_document`, `extract_fields`, `analyze_document`, `run_audit`) is traced with inputs, outputs, latency, and status.
- **Human-in-the-loop checkpoints:** workflows pause at `waiting_approval` until a reviewer approves or rejects with a note, then resume or terminate cleanly.
- **Retries and cancellation:** per-step retry budgets and run cancellation, exposed in the workspace **Agents** tab and under `/api/v1/agents/*`.

---

## Features (Milestone 6 — Developer Platform)

- **Self-service accounts & organizations:** sign up with email/password (httpOnly JWT session cookie), get a private organization workspace, invite teammates (`org_admin` or `developer`), and isolate documents, API keys, and webhooks per org.
- **Scoped API keys & rate limiting:** `dik_live_…` keys stored as SHA-256 hashes with `read`, `write`, and `admin` scopes, rotation, revocation, per-key daily usage metering, and fixed-window rate limiting (`429` + `Retry-After`).
- **Signed webhooks:** register endpoints for platform events (`document.processed`, `document.failed`, `audit.completed`, `agent.run.*`, `webhook.test`) with `DI-Signature` HMAC-SHA256 verification, replay-window protection, exponential-backoff retries, SSRF URL policy, and delivery logs.
- **TypeScript SDK (`packages/sdk`):** typed client covering documents, jobs, AI, audit, agents, webhooks, and developer keys, with `waitForDocument` polling, GET retries, and `verifyWebhookSignature`.
- **MCP:** Hosted endpoint at `/api/v1/mcp` (Streamable HTTP, API key in `Authorization: Bearer`; read-only keys only get read tools). Also available locally over stdio from `apps/mcp-server`. Both expose 13 tools to AI assistants.
- **Developer console (`/developer`):** manage API keys (one-time plaintext reveal), webhooks (one-time secret reveal, test delivery, delivery log), team members, 30-day usage, and (with `PLATFORM_SUPER_ADMIN_KEY`) platform-wide admin overview.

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
    ├── guide/                    # Modular technical guide (start at guide/README.md)
    ├── decisions.md              # Architecture decision records (ADRs)
    └── brd.md                    # Business requirements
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

- **Web:** `http://localhost:5173` (Workspace at `/workspace`, Developer console at `/developer`)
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
4. **Analyze (AI):** run `/ai/documents/{id}/{classify,extract,summarize,qa,analyze}` on a completed document, or `/ai/compare` for 2–5 documents.
5. **AI log:** `GET /ai/executions` lists every AI run with model, prompt version, latency, and tokens.
6. **Configure an audit:** copy a template from `GET /audit/templates` into `POST /audit/configs`. Each `PUT /audit/configs/{id}` saves a new version.
7. **Run the audit:** `POST /audit/runs` with `documentId` and `configId` returns findings, rule results, and an outcome.
8. **Review:** `PATCH /audit/runs/{id}/findings/{findingId}` to confirm, dismiss, or resolve a finding. `GET /audit/runs?documentId={id}` lists the history.

```bash
API=http://localhost:3001/api/v1
KEY="X-API-Key: $DI_API_KEY"
curl -H "$KEY" -F file=@invoice.pdf $API/documents             # 1. upload
curl -H "$KEY" "$API/jobs?documentId=<id>"                     # 2. track
curl -H "$KEY" $API/documents/<id>/result                      # 3. read
curl -X POST -H "$KEY" -H "Content-Type: application/json" \
     -d '{"question":"What is the total due?"}' \
     $API/ai/documents/<id>/qa                                 # 4. ask AI
curl -X POST -H "$KEY" -H "Content-Type: application/json" \
     -d '{"documentId":"<id>","configId":"<acfg_id>"}' \
     $API/audit/runs                                           # 7. run an audit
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

- [Technical Guide](docs/guide/README.md) — modular guide index
  - [Architecture](docs/guide/architecture.md) — monorepo layout, Express API, packages, entrypoints
  - [Pipeline & Jobs](docs/guide/pipeline-and-jobs.md) — 8-stage engine, job queue, retries, status rules, output contract
  - [Generative AI Engine](docs/guide/ai-engine.md) — providers, prompts, schemas, grounding
  - [Configurable Audit Engine](docs/guide/audit-engine.md) — rule types, findings, outcomes, review, versions
  - [API Reference](docs/guide/api-reference.md) — endpoints, validation, error codes
  - [Operations](docs/guide/operations.md) — commands, tests, configuration, deployment, limits
- [Architecture Decisions](docs/decisions.md) — MongoDB Atlas, Express 5, npm workspaces, engine package, Vercel, config, job queue, AI engine, audit engine
- [Business Requirements (BRD)](docs/brd.md) — platform roadmap and milestones
