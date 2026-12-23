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

## Architecture

```text
├── apps/
│   ├── web/                      # React 18 + Vite + Tailwind CSS
│   └── api/                      # Express 5 + MongoDB Atlas (Documents + GridFS)
│       └── src/openapi/          # Modular Swagger/OpenAPI: one file per resource group
├── api/
│   └── index.ts                  # Vercel serverless entrypoint for Express API
├── packages/
│   ├── shared-types/             # Shared TypeScript contracts
│   ├── evidence-engine/          # Shared evidence tracking & ID filtering (used by M1, M3, M4)
│   ├── document-engine/          # Modular pipeline (parsers, ocr, layout, normalization)
│   ├── ai-engine/                # Providers, prompts, Zod schemas, grounded AI operations
│   └── audit-engine/             # Rules, config validation & versioning, findings, review
├── tests/                        # Unit, engine, and API tests (Vitest)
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

- **Web:** `http://localhost:5173`
- **API health:** `http://localhost:3001/api/v1/health`
- **Swagger UI:** `http://localhost:3001/api/v1/docs`

Optional: add `OPENAI_API_KEY` to `apps/api/.env` to use the live model. Without it, AI features run on a deterministic mock.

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
curl -F file=@invoice.pdf $API/documents                       # 1. upload
curl "$API/jobs?documentId=<id>"                               # 2. track
curl $API/documents/<id>/result                                # 3. read
curl -X POST -H "Content-Type: application/json" \
     -d '{"question":"What is the total due?"}' \
     $API/ai/documents/<id>/qa                                 # 4. ask AI
curl -X POST -H "Content-Type: application/json" \
     -d '{"documentId":"<id>","configId":"<acfg_id>"}' \
     $API/audit/runs                                           # 7. run an audit
```

### Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check and upload limit |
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
| `GET` | `/openapi.json` | OpenAPI 3.0 spec |
| `GET` | `/docs` | Swagger UI |

---

## Deployment (Vercel)

Both the web app and API deploy together via `vercel.json` and `api/index.ts`:

1. Import the repository in Vercel (leave **Root Directory** as `.`).
2. Add `MONGO_URI` (and optionally `OPENAI_API_KEY`) in **Project Settings → Environment Variables**.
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
