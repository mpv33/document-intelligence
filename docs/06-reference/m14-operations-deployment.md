# M14 · Operations & Deployment

[← M13 · API Reference](./m13-api-reference.md) · [Guide index](../README.md) · [M15 · Design Decisions →](./m15-design-decisions.md)

| | |
|---|---|
| **Owns** | Commands, tests, configuration, logging, Vercel deployment, known limits |
| **Source** | `package.json` scripts, `tests/`, `apps/api/src/config/index.ts`, `apps/api/src/core/logger.ts`, `vercel.json`, `api/index.ts` |

## Tests and Commands

| Command | Does |
|---|---|
| `npm run setup` | Install and build packages |
| `npm run dev` | Run API (:3001) and web (:5173) |
| `npm run dev:api` / `dev:web` | Run one side only |
| `npm test` | Run all tests (186) |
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
| `tests/unit/agent-engine.test.ts` | Agent engine: sequential/parallel steps, retries, approval checkpoint pause/resume, rejection, cancellation |
| `tests/unit/webhook-engine.test.ts` | Webhook engine: HMAC signing/verification, tamper/secret/replay rejection, SSRF URL policy |
| `tests/api/developer.api.test.ts` | Developer platform: API key auth, scopes, rotation, revocation, usage metering, rate limiting (`429`), signed webhook delivery & retries |
| `tests/sdk/sdk.test.ts` | SDK end-to-end against live API: upload, `waitForDocument`, error handling, retries, key rotation, signed webhook receipt |
| `tests/mcp/mcp.test.ts` | MCP server over in-memory transport: tool listing, read-only mode, scope enforcement, upload & read |
| `tests/mcp/intelligence-flow.test.ts` | Custom fields and AI audit through the SDK (`documents.fields`, `audits.*`) and the MCP tools `extract_fields`, `run_audit`, `get_audit` |
| `tests/unit/prompt-fields-audit.test.ts` | Custom fields: prompt interpretation, answers with evidence, null reasons, type coercion, retries, prompt fencing, context trimming. AI audit: code-computed totals and dates, outcome rules |
| `tests/api/intelligence.api.test.ts` | Fields, audits, review, templates and saved prompts over HTTP; scopes; 409 while processing; organization isolation for runs, documents and jobs; OpenAPI paths |

API tests use in-memory repositories and storage, so they need no database. `FlakyFileStorage` simulates storage outages for retry tests. Fixtures are generated in memory (`tests/helpers.ts`).

## Configuration and Logging

Only secrets come from the environment (`MONGO_URI`, optional `OPENAI_API_KEY`). Everything else is in `apps/api/src/config/index.ts`.

| Setting | Source | Value |
|---|---|---|
| `mongoUri` | `MONGO_URI` (or `DATABASE_URL`) | MongoDB Atlas URI |
| `port` | `PORT` if the host sets it | `3001` |
| `corsOrigin` | `config/index.ts` | `'*'` (restrict before production use) |
| `maxSizeBytes` | `config/index.ts` | 5 MB |
| `ocrEnabled` | `config/index.ts` | `true` |
| `logLevel` | `config/index.ts` (`LOG_LEVEL` overrides) | `info` |
| `workerPollMs` | `config/index.ts` | `500` (local poll interval) |
| `jobMaxAttempts` | `config/index.ts` | `3` |
| `jobRetryBaseMs` | `config/index.ts` | `1000` (doubles each attempt) |
| `jobLeaseMs` | `config/index.ts` | `120000` |
| `openaiApiKey` | `OPENAI_API_KEY` (optional) | Unset → `MockAiProvider`; set → `OpenAiAgentsProvider` |
| `aiModel` | `config/index.ts` | `gpt-4o-mini` |
| `aiMaxRetries` | `config/index.ts` | `2` |
| `authEnabled` | `config/index.ts` | `true` (every `/api/v1/*` route except health, docs, and auth requires an API key or sign-in) |
| `platformSuperAdminKey` | `PLATFORM_SUPER_ADMIN_KEY` (`.env`) | `''` (unset disables `/api/v1/admin/*` and the Platform admin tab) |
| `jwtSecret` | derived from `PLATFORM_SUPER_ADMIN_KEY` | `di-local-dev-jwt-secret` when the key is unset |
| `rateLimitPerMinute` | `config/index.ts` | `120` |
| `webhookAllowPrivateNetworks` | `config/index.ts` | `false` (loopback and private webhook URLs are always blocked) |

Only `PLATFORM_SUPER_ADMIN_KEY` is read from `.env` for these settings. The super admin key is sent as the `X-Admin-Token` header.

Web: `VITE_API_URL` sets the API origin. `apps/web/.env.development` points it at `http://localhost:3001`; on Vercel it is unset, so calls go to the same domain.

Logs are JSON lines on stdout (warn and error on stderr). Events: `api_started`, `api_shutdown`, `api_failed_to_start`, `http_request`, `upload_rejected`, `document_uploaded`, `document_duplicate_reused`, `document_reprocess_requested`, `document_processing_started`, `document_processing_finished`, `document_engine_failed`, `job_started`, `job_succeeded`, `job_retry_scheduled`, `job_failed`, `job_retry_requested`, `ai_engine_initialized`, `ai_execution_succeeded`, `ai_execution_failed`, `audit_config_created`, `audit_config_updated`, `audit_config_deleted`, `audit_run_completed`, `audit_ai_check_failed`, `audit_finding_reviewed`, `unhandled_error`.

## Deployment (Vercel)

One Vercel project serves both apps (`vercel.json`):

- `npm run build` builds packages, API, and web; static output is `apps/web/dist`.
- `/api/*` is rewritten to `api/index.ts`, which boots the Express app once and reuses the MongoDB connection across warm invocations.
- Function limits: 60 s max duration, 1024 MB memory.
- Set `MONGO_URI` in Vercel project settings and allow `0.0.0.0/0` in Atlas Network Access.
- Optional: set `OPENAI_API_KEY` to use the live model instead of the mock provider, and `PLATFORM_SUPER_ADMIN_KEY` to enable `/api/v1/admin/*` and the operator admin view.
- `functions["api/index.ts"].includeFiles` ships `node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs`, which pdf.js loads dynamically and the bundler would otherwise drop (see [M5](../03-documents-and-extraction/m05-extraction-engine.md#pdf-worker-on-serverless)).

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
- Anonymous `/api/v1` calls are rejected with `401` (`authEnabled` is `true` in `config/index.ts`). Documents created before tenancy have no `orgId`, so only the platform super admin key can see them. Rate-limit counters and webhook retry timers are in-process; multi-instance or serverless deployments need a shared store/queue for durable retries. Webhook URL checks inspect literal hosts only (no DNS rebinding protection).

---

[← M13 · API Reference](./m13-api-reference.md) · [Guide index](../README.md) · [M15 · Design Decisions →](./m15-design-decisions.md)
