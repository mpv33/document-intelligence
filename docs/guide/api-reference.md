# API Reference

Base path `/api/v1`. Responses are `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`. List endpoints return an array and put the total in the `X-Total-Count` header.

## Endpoints

| Method | Path | Status | Behavior |
|---|---|---|---|
| `GET` | `/health` | 200 | `{ status, milestone, maxSizeBytes, ai: { provider, model } }` |
| `GET` | `/documents` | 200 | Newest first, without `result`. Query: `limit` (1–200, default 100), `offset`, `status`. |
| `POST` | `/documents` | 201 | Multipart `file`. Returns the existing record if the same file (SHA-256) was uploaded before. |
| `GET` | `/documents/:id` | 200 | One record, without `result` |
| `GET` | `/documents/:id/result` | 200 | `NormalizedDocument`. 409 while processing. |
| `POST` | `/documents/:id/reprocess` | 202 | Queues a new processing job. 409 `JOB_ALREADY_ACTIVE` if one is active. |
| `GET` | `/documents/:id/file` | 200 | Original file. Inline for PDF/images, attachment otherwise; `?download=1` forces download. Sent with `Content-Security-Policy: sandbox`. |
| `GET` | `/documents/:id/verify` | 200 | `{ sha256, expectedSha256, valid }`: stored original vs. processed checksum. 409 while processing. |
| `DELETE` | `/documents/:id` | 200 | Delete record, result, original, and its jobs |
| `GET` | `/jobs` | 200 | Newest first. Query: `limit` (1–200, default 50), `offset`, `status` (`queued`, `running`, `succeeded`, `failed`), `documentId`. |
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
| `GET` | `/openapi.json` | 200 | OpenAPI 3.0 spec for every endpoint |
| `GET` | `/docs` | 200 | Swagger UI for the spec |

```bash
API=https://document-intelligence-m.vercel.app/api/v1   # or http://localhost:3001/api/v1
curl -F file=@invoice.pdf $API/documents
curl "$API/jobs?documentId=<id>"
curl $API/documents/<id>/result
curl -X POST $API/documents/<id>/reprocess
curl -X POST -H "Content-Type: application/json" -d '{"question":"What is the total?"}' $API/ai/documents/<id>/qa

# Audit: copy a template into a config, run it, review a finding
curl -s $API/audit/templates | jq '.data[] | select(.id=="invoice") | .config' > invoice-config.json
curl -X POST -H "Content-Type: application/json" -d @invoice-config.json $API/audit/configs
curl -X POST -H "Content-Type: application/json" -d '{"documentId":"<id>","configId":"<acfg_id>"}' $API/audit/runs
curl -X PATCH -H "Content-Type: application/json" -d '{"status":"dismissed","reviewer":"alex","note":"Checked PO"}' \
  $API/audit/runs/<arun_id>/findings/<fnd_id>
```

Accepted formats: PDF, DOCX, PNG, JPEG, WebP, TIFF, GIF. Unsupported files are accepted at upload and marked `failed` with `UNSUPPORTED_FILE_TYPE`.

## Validation

Query and body parameters are validated with Zod (`src/validation.ts`). A bad value returns `400 VALIDATION_ERROR` with the failing field in `error.details.issues`:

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
| 404 | `NOT_FOUND`, `DOCUMENT_NOT_FOUND`, `ROUTE_NOT_FOUND` | Unknown ID or route |
| 404 | `ORIGINAL_NOT_STORED` | Record exists but its original file is not in GridFS |
| 404 | `AUDIT_CONFIG_NOT_FOUND`, `AUDIT_CONFIG_VERSION_NOT_FOUND`, `AUDIT_RUN_NOT_FOUND`, `FINDING_NOT_FOUND` | Unknown audit config, version, run, or finding |
| 409 | `AUDIT_CONFIG_VERSION_CONFLICT` | Config update sent with a stale `expectedVersion`, or a concurrent update won |
| 409 | `RESULT_NOT_READY` | Result, verify, or AI requested before processing finished |
| 409 | `JOB_ALREADY_ACTIVE` | Reprocess or retry while a job for the document is queued or running |
| 409 | `JOB_NOT_FAILED` | Retry requested for a job that did not fail |
| 413 | `FILE_TOO_LARGE` | Over the 5 MB upload limit. On Vercel, bodies over 4.5 MB are rejected by Vercel before reaching the API. |
| 502 | AI error code (`OPENAI_AGENTS_HTTP_429`, `INVALID_AI_JSON`, `AI_SCHEMA_VALIDATION_FAILED`, `AI_EXECUTION_FAILED`, …) | AI provider failed after retries, or returned output that failed validation. The failed run is still logged to `AiExecution`. |
| 500 | `INTERNAL_ERROR` | Unhandled error |

Engine codes (in `result.errors` / `result.warnings`): fatal `EMPTY_FILE`, `FILE_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE`, `INGESTION_FAILED`, `DETECTION_FAILED`, `PARSING_FAILED`; recoverable `SCAN_DETECTION_FAILED`, `OCR_FAILED`, `LAYOUT_FAILED`, `EVIDENCE_FAILED`, `PROCESSING_FAILED`; warnings `SCANNED_PAGE_DETECTED`, `PDF_RENDER_FAILED`, `OCR_SKIPPED`.

Job error codes (in `job.lastError` and the document's failed result): `ORIGINAL_NOT_STORED`, `JOB_FAILED`.

Audit run warnings (in `run.warnings`; the run still succeeds): `EXTRACTION_FAILED`, `EXTRACTION_SKIPPED`, `UNKNOWN_FIELD_IGNORED`.
