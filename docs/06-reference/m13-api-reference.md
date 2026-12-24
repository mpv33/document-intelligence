# M13 · API Reference

[← M12 · Data Model](./m12-data-model.md) · [Guide index](../README.md) · [M14 · Operations & Deployment →](./m14-operations-deployment.md)

Every `/api/v1` endpoint in one table. Live, interactive version: `/api/v1/docs` (Swagger UI); machine-readable spec: `/api/v1/openapi.json`. The module that owns each group is linked in the [guide index](../README.md).

Base path `/api/v1`. Responses are `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`. List endpoints return an array and put the total in the `X-Total-Count` header.

## Endpoints

| Method | Path | Status | Behavior |
|---|---|---|---|
| `GET` | `/health` | 200 | `{ status, milestone, maxSizeBytes, ai: { provider, model } }` |
| `POST` | `/auth/signup` | 201 | Body: `email`, `password` (≥ 8 chars), `name`, optional `orgName` or `inviteToken`. Sets `di_session` cookie. |
| `POST` | `/auth/login` | 200 | Body: `email`, `password`. Sets `di_session` cookie. |
| `POST` | `/auth/admin/login` | 200 | Body: `key` (the `PLATFORM_SUPER_ADMIN_KEY`). Sets a 12-hour super admin `di_session` cookie that can see every organization in the workspace, console, and `/admin/*`. Rate limited per IP. |
| `POST` | `/auth/logout` | 200 | Revokes the session token server-side and clears the `di_session` cookie. |
| `GET` | `/auth/me` | 200 | Returns `{ authenticated, session }` for the current cookie or Bearer JWT. |
| `POST` | `/auth/switch-org` | 200 | Body: `orgId`. Switches the active organization in the session cookie. |
| `GET` | `/orgs/current/members` | 200 | Lists members and pending invites for the current organization. |
| `POST` | `/orgs/current/invites` | 201 | Body: `email`, `role` (`org_admin` or `developer`). Adds existing users or creates an invite (`org_admin` only). |
| `DELETE` | `/orgs/current/members/:userId` | 200 | Removes a member from the current organization (`org_admin` only). |
| `GET` | `/admin/overview` | 200 | Platform totals; per-organization members, documents, storage, keys, webhooks, 30-day requests, and last activity; per-user organizations, roles, and uploads; the 25 most recent uploads. Super admin session or `X-Admin-Token` required. |
| `GET` | `/documents` | 200 | Newest first, without `result`. Query: `limit` (1–200, default 100), `offset`, `status`. |
| `POST` | `/documents` | 201 | Multipart `file`. Returns the existing record if the same file (SHA-256) was uploaded before. |
| `GET` | `/documents/:id` | 200 | One record, without `result` |
| `GET` | `/documents/:id/result` | 200 | `NormalizedDocument`. 409 while processing. |
| `POST` | `/documents/:id/reprocess` | 202 | Queues a new processing job. 409 `JOB_ALREADY_ACTIVE` if one is active. |
| `GET` | `/documents/:id/file` | 200 | Original file. Inline for PDF/images, attachment otherwise; `?download=1` forces download. Sent with `Content-Security-Policy: sandbox`. |
| `GET` | `/documents/:id/verify` | 200 | `{ sha256, expectedSha256, valid }`: stored original vs. processed checksum. 409 while processing. |
| `DELETE` | `/documents/:id` | 200 | Delete record, result, original, and its jobs |
| `POST` | `/documents/:id/fields` | 201 | Body: `prompt` (≤ 2000 chars). The LLM interprets the prompt into typed fields, then answers each from the extracted JSON only. Returns `{ prompt, fields[{name,type,description}], values{name:{value, confidence, evidenceIds, reason?}}, model, promptVersion, contextTrimmed }`. Missing values are `null` with a `reason`. 409 while processing. |
| `GET` | `/documents/:id/fields` | 200 | Previous field runs, newest first. Query: `limit` (1–100, default 20). |
| `PATCH` | `/documents/:id/fields/:runId/values/:fieldName` | 200 | Body: `status` (`approved`, `edited`, `rejected`), optional `editedValue`, `note`. Stores the reviewer decision on that value; `edited` also replaces the value. |
| `GET` | `/documents/:id/suggestions` | 200 | Detected document type plus tailored placeholders and clickable prompts for custom fields and AI audit. Cached per document version. 409 while processing. |
| `GET` | `/audit-templates` | 200 | Starter audit instructions: `invoice`, `contract`, `document-quality`. |
| `POST` | `/documents/:id/audits` | 201 | Body: `instructions` (≤ 6000 chars) and/or `templateId`. Returns checks, findings (`passed`, `failed`, `not_applicable`; severity; explanation; evidence IDs; `computed` values for arithmetic and date checks) and an outcome (`passed`, `needs_review`, `failed`). |
| `GET` | `/documents/:id/audits` | 200 | Audit runs for a document, newest first. |
| `GET` | `/audits/:runId` | 200 | One audit run. |
| `PATCH` | `/audits/:runId/findings/:findingId` | 200 | Body: `status` (`accepted` or `dismissed`), optional `note`. Recomputes the outcome: dismissed findings no longer count; an accepted failed finding fails the audit. |
| `GET` | `/saved-prompts` | 200 | Saved prompts and audit instructions for your organization. Query: `kind` (`fields` or `audit`). |
| `POST` | `/saved-prompts` | 201 | Body: `kind`, `name`, `text`. |
| `DELETE` | `/saved-prompts/:id` | 200 | Delete a saved prompt from your organization. |
| `GET` | `/jobs` | 200 | Newest first. Query: `limit` (1–200, default 50), `offset`, `status` (`queued`, `running`, `succeeded`, `failed`), `documentId`. Organization-scoped callers must pass a `documentId` they own (400 `DOCUMENT_ID_REQUIRED`). |
| `GET` | `/jobs/:id` | 200 | One job: `status`, `attempts`, `maxAttempts`, `runAt`, `lastError`, timestamps |
| `POST` | `/jobs/:id/retry` | 202 | Re-queues a `failed` job with a fresh attempt budget. 409 `JOB_NOT_FAILED` otherwise. |
| `POST` | `/ai/documents/:id/classify` | 200 | Body (optional): `candidateLabels`, `model`. |
| `POST` | `/ai/documents/:id/extract` | 200 | Body: `schema` (1–50 fields of `{ name, type, required? }`), optional `model`. |
| `POST` | `/ai/documents/:id/summarize` | 200 | Body (optional): `focus`, `model`. |
| `POST` | `/ai/documents/:id/qa` | 200 | Body: `question`, optional `model`. |
| `POST` | `/ai/documents/:id/analyze` | 200 | Body (optional): `instructions`, `model`. |
| `POST` | `/ai/compare` | 200 | Body: `documentIds` (2–5), optional `focus`, `model`. |
| `GET` | `/ai/executions` | 200 | AI run log, newest first. Query: `limit`, `offset`, `documentId`, `operation`. Total in `X-Total-Count`. |
| `GET` | `/audit/templates` | 200 | Built-in starting configs: `document-quality`, `invoice`, `contract`. |
| `GET` | `/audit/configs` | 200 | Latest version of each config. Query: `limit`, `offset`. Total in `X-Total-Count`. |
| `POST` | `/audit/configs` | 201 | Body: `name`, `extractionSchema`, `rules`, `thresholds`, `dateOrder?` (`auto`, `dmy`, `mdy`). Starts at version 1. |
| `GET` | `/audit/configs/:id` | 200 | Latest version |
| `PUT` | `/audit/configs/:id` | 200 | Full config, plus optional `expectedVersion`. Saves a new version. 409 `AUDIT_CONFIG_VERSION_CONFLICT` if `expectedVersion` is stale. |
| `DELETE` | `/audit/configs/:id` | 200 | Deletes the config and its versions. Runs are kept. |
| `GET` | `/audit/configs/:id/versions` | 200 | All versions, newest first |
| `GET` | `/audit/configs/:id/versions/:version` | 200 | One version |
| `POST` | `/audit/runs` | 201 | Body: `documentId`, `configId`, optional `configVersion`, `fields`, `skipAi`. 409 while the document is processing. |
| `GET` | `/audit/runs` | 200 | Audit history, newest first. Query: `limit`, `offset`, `documentId`, `configId`. |
| `GET` | `/audit/runs/:id` | 200 | One run: fields, rule results, findings, summary, history |
| `PATCH` | `/audit/runs/:id/findings/:findingId` | 200 | Body: `status` (`open`, `confirmed`, `dismissed`, `resolved`), optional `reviewer`, `note`. Recomputes the outcome. |
| `GET` | `/agents/workflows` | 200 | Built-in agent workflow definitions |
| `POST` | `/agents/runs` | 201 | Body: `documentId`, `workflowId`, optional `auditConfigId`, `extractionSchema`. Runs until completion or `waiting_approval`. |
| `GET` | `/agents/runs` | 200 | List agent runs, newest first. Query: optional `documentId`. |
| `GET` | `/agents/runs/:runId` | 200 | One agent run with step traces and tool calls |
| `POST` | `/agents/runs/:runId/approve` | 200 | Body: `approved` (boolean), optional `reviewer`, `note`. Resumes or rejects a `waiting_approval` run. |
| `POST` | `/agents/runs/:runId/cancel` | 200 | Cancels a non-terminal agent run |
| `GET` | `/me` | 200 | Returns `{ authenticated, kind, keyId, scopes }` for the current credential |
| `GET` | `/developer/keys` | 200 | List API keys (metadata only; admin) |
| `POST` | `/developer/keys` | 201 | Body: `name`, `scopes` (`read`, `write`, `admin`). Returns plaintext `key` once (admin). |
| `DELETE` | `/developer/keys/:id` | 200 | Revoke an API key immediately (admin) |
| `POST` | `/developer/keys/:id/rotate` | 201 | Issue replacement key and revoke the old one (admin) |
| `GET` | `/developer/usage` | 200 | Daily per-key request/read/write/error counts. Query: `days` (1–90, default 30; admin). |
| `GET` | `/webhooks/events` | 200 | Subscribable platform event types |
| `ALL` | `/mcp` | 200 | Hosted MCP endpoint (Streamable HTTP). Send `Authorization: Bearer dik_…`; keys without the `write` scope only get read tools. `?readOnly=true` can narrow a read-write key further but never widens access. Each tool call is scope-checked like a direct API call. |
| `GET` | `/webhooks` | 200 | List webhook endpoints (secrets are never returned) |
| `POST` | `/webhooks` | 201 | Body: `url`, optional `events` (defaults to `['*']`). Returns signing `secret` once. |
| `DELETE` | `/webhooks/:id` | 200 | Delete a webhook endpoint |
| `POST` | `/webhooks/:id/test` | 200 | Send a signed `webhook.test` event and return the first attempt |
| `GET` | `/webhooks/:id/deliveries` | 200 | Recent deliveries for an endpoint. Query: `limit` (1–200, default 50). |
| `GET` | `/openapi.json` | 200 | OpenAPI 3.0 spec for every endpoint |
| `GET` | `/docs` | 200 | Swagger UI for the spec |

**Session cookie rules.** `di_session` is `HttpOnly`, `SameSite=Strict`, and `Secure` in production. User sessions last 7 days and super admin sessions 12 hours, with no sliding renewal. Logout and organization switching revoke the old token server-side. Cookie-authenticated writes and sign-in/sign-up/logout requests from an origin other than the API or a trusted web origin (`trustedWebOrigins` in `apps/api/src/config/index.ts`) return `403 CSRF_ORIGIN_REJECTED`.

**Legacy groups.** `/ai/*`, `/audit/*` (configs and runs), and `/agents/*` are earlier modules that are still mounted and tested, though the workspace now uses custom fields (`/documents/:id/fields`) and AI audit (`/documents/:id/audits`).

## Quickstart

See the end-to-end curl quickstart in the root [`README.md`](../../README.md), or jump to the module that owns each step:

- [M4 · Documents & Processing Jobs](../03-documents-and-extraction/m04-documents-jobs.md)
- [M6 · AI Engine & Custom Fields](../04-ai-and-audit/m06-ai-engine-custom-fields.md)
- [M7 · AI Audit](../04-ai-and-audit/m07-ai-audit.md)

## Validation

Query and body parameters are validated with Zod (`src/core/validation.ts`). A bad value returns `400 VALIDATION_ERROR` with the failing field in `error.details.issues`:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed.",
  "details": { "issues": [{ "path": "limit", "message": "Invalid input: expected number, received NaN" }] } } }
```

## Error Codes

| HTTP | Code | Cause |
|---|---|---|
| 400 | `FILE_REQUIRED`, `UPLOAD_ERROR` | No `file` field, or bad multipart |
| 400 | `VALIDATION_ERROR` | Query or body parameter failed validation |
| 400 | `COMPARE_MIN_DOCUMENTS` | `/ai/compare` given fewer than two distinct document IDs |
| 401 | `API_KEY_REQUIRED`, `AUTH_REQUIRED`, `INVALID_API_KEY`, `SUPER_ADMIN_REQUIRED` | Missing or invalid session, API key, or `X-Admin-Token` |
| 403 | `INSUFFICIENT_SCOPE` | API key lacks the required scope (`read`, `write`, or `admin`) |
| 404 | `NOT_FOUND`, `DOCUMENT_NOT_FOUND`, `ROUTE_NOT_FOUND` | Unknown ID or route |
| 404 | `ORIGINAL_NOT_STORED` | Record exists but its original file is not in GridFS |
| 404 | `AUDIT_CONFIG_NOT_FOUND`, `AUDIT_CONFIG_VERSION_NOT_FOUND`, `AUDIT_RUN_NOT_FOUND`, `FINDING_NOT_FOUND` | Unknown audit config, version, run, or finding |
| 409 | `AUDIT_CONFIG_VERSION_CONFLICT` | Config update sent with a stale `expectedVersion`, or a concurrent update won |
| 409 | `RESULT_NOT_READY` | Result, verify, or AI requested before processing finished |
| 409 | `JOB_ALREADY_ACTIVE` | Reprocess or retry while a job for the document is queued or running |
| 409 | `JOB_NOT_FAILED` | Retry requested for a job that did not fail |
| 413 | `FILE_TOO_LARGE` | Over the 5 MB upload limit. On Vercel, bodies over 4.5 MB are rejected by Vercel before reaching the API. |
| 429 | `RATE_LIMITED` | Exceeded per-minute rate limit; retry after `Retry-After` seconds |
| 502 | AI error code (`OPENAI_AGENTS_HTTP_429`, `INVALID_AI_JSON`, `AI_SCHEMA_VALIDATION_FAILED`, `AI_EXECUTION_FAILED`, …) | AI provider failed after retries, or returned output that failed validation. The failed run is still logged to `AiExecution`. |
| 500 | `INTERNAL_ERROR` | Unhandled error |

Engine codes (in `result.errors` / `result.warnings`): fatal `EMPTY_FILE`, `FILE_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE`, `INGESTION_FAILED`, `DETECTION_FAILED`, `PARSING_FAILED`; recoverable `SCAN_DETECTION_FAILED`, `OCR_FAILED`, `LAYOUT_FAILED`, `EVIDENCE_FAILED`, `PROCESSING_FAILED`; warnings `SCANNED_PAGE_DETECTED`, `PDF_RENDER_FAILED`, `OCR_SKIPPED`.

Job error codes (in `job.lastError` and the document's failed result): `ORIGINAL_NOT_STORED`, `JOB_FAILED`.

Audit run warnings (in `run.warnings`; the run still succeeds): `EXTRACTION_FAILED`, `EXTRACTION_SKIPPED`, `UNKNOWN_FIELD_IGNORED`.

---

[← M12 · Data Model](./m12-data-model.md) · [Guide index](../README.md) · [M14 · Operations & Deployment →](./m14-operations-deployment.md)
