# Architecture Decisions

## ADR-001: MongoDB Atlas (replaces PostgreSQL)

- **Status:** Accepted (2026-12-23). Reflected in BRD §4 Database (originally PostgreSQL).
- **Decision:** Use MongoDB Atlas through the official `mongodb` v7 driver.
- **Why:** Docker is unavailable on the dev machine, and the normalized result is JSON-shaped.
- **How:** `apps/api/src/core/database.ts` connects with `MONGO_URI`. `DocumentRepository` is the interface. `DocumentStore` implements it on collection `Document`, with indexes `Document_createdAt_idx`, `Document_status_idx`, and `Document_checksum_idx`. Original files are stored in GridFS bucket `originals`. Tests use in-memory implementations.

## ADR-002: Express 5 (replaces NestJS)

- **Status:** Accepted (2026-12-23). Reflected in BRD §4 Framework (originally NestJS).
- **Decision:** Use Express 5 with TypeScript for `apps/api`.
- **Why:** Milestone 1 has eight routes. NestJS decorators and DI added setup cost, and the decorator metadata did not work under `tsx`.
- **How:** `createApp(documents)` in `apps/api/src/app.ts` takes the service as a parameter, so tests can inject fakes. `multer` handles uploads. One error handler returns the standard envelope. Document logic lives in `packages/document-engine` and does not depend on Express.

## ADR-003: npm Workspaces (replaces pnpm)

- **Status:** Accepted (2026-12-23). Supersedes BRD §5 `pnpm-workspace.yaml`.
- **Decision:** Use npm workspaces (`apps/*`, `packages/*`) with `package-lock.json`.
- **Why:** Works with the Node.js that is already installed. No pnpm install needed.
- **How:** The root `package.json` defines the workspaces and the scripts `setup`, `dev`, `dev:api`, `dev:web`, `build`, `start`, `test`.

## ADR-004: One engine package with modules (replaces six packages)

- **Status:** Accepted (2026-12-23). Supersedes the BRD's separate `document-parsers`, `ocr-engine`, `layout-engine`, `normalization`, and `evidence-engine` packages.
- **Decision:** Keep `packages/shared-types` and one `packages/document-engine` with folders `parsers/`, `ocr/`, `layout/`, `evidence/`, `normalization/`.
- **Why:** Most stage packages were one or two files, each with its own `package.json`, `tsconfig.json`, and build step. A single package keeps the same boundaries with less setup.
- **How:** `packages/document-engine/src/index.ts` exports every module. A module can be split back into its own package later if it needs independent deployment.

## ADR-005: Deploy web and API on Vercel

- **Status:** Accepted (2026-12-23).
- **Decision:** Host the static web app and the Express API in one Vercel project.
- **Why:** One URL, no CORS setup between domains, and no separate server to run.
- **How:** `vercel.json` rewrites `/api/*` to `api/index.ts`, which reuses one Express app and MongoDB connection per warm function. On Vercel (`process.env.VERCEL`), upload processing finishes before the response because functions stop after responding.
- **Trade-offs:** 4.5 MB upload limit and 60 s processing limit on Vercel. A queue and worker (BRD Milestone 2) removes both.

## ADR-006: Configuration in code, secret in env

- **Status:** Accepted (2026-12-23).
- **Decision:** `.env` holds only `MONGO_URI`. Port, CORS, size limit, OCR, and log level live in `apps/api/src/config/index.ts`.
- **Why:** One place to read the settings, and only the secret is kept out of the repository.

## ADR-007: MongoDB-backed job queue (defers Redis + BullMQ)

- **Status:** Accepted (2026-12-23). Milestone 2 item 3–4. Revisit when throughput needs a dedicated broker.
- **Decision:** Store jobs in a MongoDB collection `Job`. A worker claims work with one atomic `findOneAndUpdate`. The job model and repository are interfaces, so BullMQ can replace the store later without changing the service.
- **Why:** No Redis service to run or pay for. It works on Vercel and Atlas with the infrastructure already in use. Crash recovery comes from a lease (`lockedUntil`), not a broker.
- **How:** `JobWorker` runs due jobs with exponential backoff and marks a job failed after `jobMaxAttempts`. Non-retryable errors (missing original) fail at once. Locally, `startWorker()` polls. On Vercel, `drain()` runs before the response.
- **Trade-offs:** Polling adds database reads. Retries that are scheduled for later need a trigger on Vercel (Cron) until a real queue exists.

## ADR-008: Zod for request validation, OpenAPI as the contract

- **Status:** Accepted (2026-12-23). Milestone 2 items 10–11.
- **Decision:** Validate query parameters with Zod schemas (`parseOrThrow`) and return `400 VALIDATION_ERROR`. Hand-write the OpenAPI 3.0 spec as modular files in `apps/api/src/openapi/` (one file per resource group, assembled in `index.ts`) and serve it with Swagger UI at `/api/v1/docs`.
- **Why:** Zod gives typed parsing and clear field errors with one dependency. A hand-written spec has no build step and no code generator to maintain.
- **Trade-offs:** The spec and the routes can drift. Tests check that key paths exist in the spec, not every field.

## ADR-009: OpenAI Agents SDK behind a provider adapter

- **Status:** Accepted (2026-12-23). Milestone 3 item 1. The live path has been verified against the OpenAI API (`gpt-4o-mini`) for all six operations.
- **Decision:** `packages/ai-engine` defines an `AiProvider` interface. `OpenAiAgentsProvider` implements it with `@openai/agents`. `MockAiProvider` is used when `OPENAI_API_KEY` is unset. Milestone 5 agents will build on the same SDK.
- **Why:** The BRD names the OpenAI Agents SDK and requires replaceable providers. The adapter keeps the engine independent of one SDK. The mock keeps tests and local runs free and deterministic.
- **Trade-offs:** Mock answers are templates, so they test wiring, not answer quality. Automated tests run on the mock, so changes to prompts or the SDK still need a manual live check.

## ADR-010: Versioned prompts, validated output, evidence-checked grounding

- **Status:** Accepted (2026-12-23). Milestone 3 items 9–13.
- **Decision:** Prompts are versioned in code (`PROMPT_REGISTRY`, semantic versions). Model output is parsed and validated with Zod. Evidence IDs that are not in the document are removed. Each statement is labeled `fact` or `inference`. Every run is stored in `AiExecution`, including failed runs.
- **Why:** The BRD requires AI output to be checkable against evidence, model and prompt versions to be recorded, and invalid output to fail safely.
- **Trade-offs:** The check confirms that a cited ID exists, not that its text supports the claim. Prompts live in code, so a prompt change needs a deploy. A managed prompt store is a later step.

## ADR-011: Pure audit engine; AI runs outside it

- **Status:** Accepted (2026-12-23). Milestone 4 items 2–13.
- **Decision:** `packages/audit-engine` evaluates rules as a pure function (`evaluateAudit`) with no I/O and no AI calls. `AuditService` in the API extracts fields and runs `ai_anomaly` checks through `AiService` first, then passes the results to the engine. Configs are JSON validated with Zod. The rule types are fixed (`required_field`, `completeness`, `cross_field`, `numeric_range`, `date_range`, `text_pattern`, `field_format`, `ai_anomaly`), and rules can reference only declared extraction fields or `$` built-ins. AI failures turn the affected rules into `error` and the run into `incomplete`. They never fail the request.
- **Why:** The BRD requires deterministic checks to be reproducible and AI findings to be distinguishable. Keeping the engine pure makes reproducibility testable, and every AI call is still logged to `AiExecution`. A fixed set of typed rules can be validated before it runs, unlike user-supplied code or expressions.
- **Trade-offs:** Deterministic results are only as stable as their inputs. AI-extracted field values can differ between runs, so reproducibility applies to the same field values (pass `fields` or reuse a run's `fields`). New rule types need code. `text_pattern` runs user regexes; the 200-character pattern limit reduces but does not remove catastrophic-backtracking risk. AI calls run inside the request and count against Vercel's 60 s limit.

## ADR-012: Versioned configs with run snapshots and review history

- **Status:** Accepted (2026-12-23). Milestone 4 items 1, 12, 14–15.
- **Decision:** Each config update stores a new version in `AuditConfigVersion`. Rule versions increase only when that rule's definition changes. Updates accept `expectedVersion` for optimistic concurrency. Each `AuditRun` stores the full config snapshot it used. Findings carry a review status (`open`, `confirmed`, `dismissed`, `resolved`). Review changes recompute the outcome and are appended to the run's `history`.
- **Why:** The BRD requires runs to preserve the config and rule versions used, and requires human review and an audit history. Snapshots keep old runs explainable after a config is edited or deleted.
- **Trade-offs:** Snapshots duplicate config data in every run. Review updates replace the whole run document, so two reviewers saving at the same moment can overwrite each other. There is no authentication yet, so `reviewer` is a free-text name, not a verified identity (API keys are planned for Milestone 7).
