# Operations

## Tests and Commands

| Command | Does |
|---|---|
| `npm run setup` | Install and build packages |
| `npm run dev` | Run API (:3001) and web (:5173) |
| `npm run dev:api` / `dev:web` | Run one side only |
| `npm test` | Run all tests (112) |
| `npm run build` | Build packages, API, web |

| Test file | Covers |
|---|---|
| `tests/document-engine.test.ts` | End-to-end engine: text PDF, DOCX tables, OCR, unsupported file |
| `tests/api/documents.api.test.ts` | Document routes: upload, result, 404/409, delete, file serving, verify, dedupe |
| `tests/api/jobs.api.test.ts` | Jobs: success, retry with backoff, max attempts, manual retry, missing original, reprocess, 409s, validation, pagination, delete cleanup, OpenAPI |
| `tests/api/ai.api.test.ts` | AI routes: all operations, 400/404/409, provider failure returns 502 and logs the run, OpenAPI paths |
| `tests/unit/mime.test.ts` | Magic bytes, extension fallback |
| `tests/unit/layout.test.ts` | Block types, table detection, DOCX tables |
| `tests/unit/evidence.test.ts` | `ev_` IDs, page lookup, bbox union |
| `tests/unit/normalization.test.ts` | `deriveStatus`, text joining, normalization |
| `tests/unit/ai-engine.test.ts` | AI engine: all six operations on the mock, evidence filtering, retries, non-retryable failure |
| `tests/unit/ai-eval.test.ts` | Evaluation cases: classification accuracy on fixtures, fact vs. inference, evidence grounding |
| `tests/unit/audit-engine.test.ts` | Audit engine: value parsing, config validation, templates, every rule type, conditions, evidence links, reproducibility, AI findings, error → `incomplete`, review, rule versioning |
| `tests/api/audit.api.test.ts` | Audit routes: templates, config create/update/versions/conflict, runs with AI, deterministic runs, pinned versions, review and history, 404/409, runs kept after config delete, AI provider failure → `incomplete`, OpenAPI paths |

API tests use in-memory repositories and storage, so they need no database. `FlakyFileStorage` simulates storage outages for retry tests. Fixtures are generated in memory (`tests/helpers.ts`).

## Configuration and Logging

Only secrets come from the environment (`MONGO_URI`, optional `OPENAI_API_KEY`). Everything else is in `apps/api/src/config.ts`.

| Setting | Source | Value |
|---|---|---|
| `mongoUri` | `MONGO_URI` (or `DATABASE_URL`) | MongoDB Atlas URI |
| `port` | `PORT` if the host sets it | `3001` |
| `corsOrigin` | `config.ts` | `'*'` (restrict before production use) |
| `maxSizeBytes` | `config.ts` | 5 MB |
| `ocrEnabled` | `config.ts` | `true` |
| `logLevel` | `config.ts` (`LOG_LEVEL` overrides) | `info` |
| `workerPollMs` | `config.ts` | `500` (local poll interval) |
| `jobMaxAttempts` | `config.ts` | `3` |
| `jobRetryBaseMs` | `config.ts` | `1000` (doubles each attempt) |
| `jobLeaseMs` | `config.ts` | `120000` |
| `openaiApiKey` | `OPENAI_API_KEY` (optional) | Unset → `MockAiProvider`; set → `OpenAiAgentsProvider` |
| `aiModel` | `config.ts` | `gpt-4o-mini` |
| `aiMaxRetries` | `config.ts` | `2` |

Web: `VITE_API_URL` sets the API origin. `apps/web/.env.development` points it at `http://localhost:3001`; on Vercel it is unset, so calls go to the same domain.

Logs are JSON lines on stdout (warn and error on stderr). Events: `api_started`, `api_shutdown`, `api_failed_to_start`, `http_request`, `upload_rejected`, `document_uploaded`, `document_duplicate_reused`, `document_reprocess_requested`, `document_processing_started`, `document_processing_finished`, `document_engine_failed`, `job_started`, `job_succeeded`, `job_retry_scheduled`, `job_failed`, `job_retry_requested`, `ai_engine_initialized`, `ai_execution_succeeded`, `ai_execution_failed`, `audit_config_created`, `audit_config_updated`, `audit_config_deleted`, `audit_run_completed`, `audit_ai_check_failed`, `audit_finding_reviewed`, `unhandled_error`.

## Deployment (Vercel)

One Vercel project serves both apps (`vercel.json`):

- `npm run build` builds packages, API, and web; static output is `apps/web/dist`.
- `/api/*` is rewritten to `api/index.ts`, which boots the Express app once and reuses the MongoDB connection across warm invocations.
- Function limits: 60 s max duration, 1024 MB memory.
- Set `MONGO_URI` in Vercel project settings and allow `0.0.0.0/0` in Atlas Network Access.
- Optional: set `OPENAI_API_KEY` to use the live model instead of the mock provider.

## Limits

- Jobs run in-process. There is no separate worker service yet, and retries that are scheduled for later run only when the worker is triggered. Locally, the poll loop handles this. On Vercel, a scheduled Vercel Cron that calls a worker endpoint is needed for background retries. Redis + BullMQ is the upgrade path if throughput grows.
- Vercel caps request bodies at 4.5 MB, so uploads larger than that only work locally.
- A document must finish processing within the 60 s function limit on Vercel.
- Table detection is heuristic (column gaps over 28 px across at least 2 rows).
- CORS allows all origins.
- AI runs use the deterministic mock provider when `OPENAI_API_KEY` is unset, and `OpenAiAgentsProvider` (`@openai/agents`) when set.
- AI calls run inside the request and count against the function time limit. Long documents are truncated in prompts.
- An audit run makes one AI extraction call plus one call per `ai_anomaly` rule, one after another. A live invoice audit took about 13 s, so configs with many AI rules can approach the 60 s limit on Vercel.
- AI-extracted field values can differ between runs, so audit results are reproducible only for the same field values. AI anomaly findings can be wrong; they start as `open` for human review.
- There is no authentication yet. Anyone with API access can edit audit configs, and `reviewer` is a free-text name.
