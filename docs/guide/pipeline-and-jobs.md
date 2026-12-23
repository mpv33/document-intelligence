# Pipeline & Jobs

## Processing Flow

```text
POST /api/v1/documents (field "file")
  ├─► sha256 matches an existing document? → return it (no duplicate)
  └─► store original in GridFS, save record { status: "queued" }, create job → 201

Job worker (JobWorker → DocumentsService.processDocument)
  claim the oldest due job: queued with runAt ≤ now, or running with an expired lease
  attempts + 1 · status "processing"
  1. ingestion       non-empty, ≤ 5 MB
  2. detection       MIME from bytes (file-type), fallback to extension
  3. parsing         PDF (pdfjs-dist) | DOCX (mammoth) | image (sharp)
  4. scan-detection  page is scanned if embedded text < 24 chars
  5. ocr             render PDF page (@napi-rs/canvas) or use image → tesseract.js
  6. layout          text items → blocks; column-gap tables
  7. evidence        ev_<uuid> refs for metadata, pages, blocks, tables
  8. normalization   join text, durations, deriveStatus()
  → save NormalizedDocument + final status; job → succeeded
```

Each stage is recorded in `processing.stages` with its status and duration. A failing stage adds an error and processing continues, so partial output is kept.

## Jobs, retries, and failures

| Situation | What happens |
|---|---|
| Engine finds a bad file (unsupported, empty) | Normal result with `status: failed`. Job is `succeeded`: processing finished. |
| Infrastructure error (storage or database outage) | Job goes back to `queued` with backoff: 1 s, 2 s, 4 s… up to `jobMaxAttempts` (3). |
| Original file missing | Job fails at once (`ORIGINAL_NOT_STORED`). Retrying cannot fix it. |
| Attempts exhausted | Job `failed`; document gets a failed result with the job's `lastError`. |
| Worker crashes mid-job | The lease (`jobLeaseMs`, 2 min) expires and another worker claims the job. |
| Manual retry | `POST /jobs/:id/retry` resets attempts and re-queues a failed job. |
| Reprocess | `POST /documents/:id/reprocess` queues a new job. Returns `409` if one is already queued or running. |

Local: `main.ts` polls for due jobs every 500 ms. Vercel: `DocumentsService` runs due jobs before the response, because functions stop after responding. Retries scheduled for later run only when another request triggers the worker (see [Operations](operations.md#limits)).

## Status Rules (`deriveStatus`)

| Errors | Extracted text | Status |
|---|---|---|
| None | Yes | `completed` |
| None | No | `failed` |
| Any | Yes | `partial` |
| Fatal | No | `failed` |

## Output Contract (`NormalizedDocument`)

```text
id, status                 completed | partial | failed
source                     { filename, mimeType, sizeBytes, checksum (sha256) }
metadata                   { pageCount, title?, author?, format? }
text                       pages joined with "\n\n"
pages[]                    { pageNumber, text, isScanned, ocrApplied, blocks[], tables[], evidenceIds[] }
tables[]                   { id, pageNumber, rows, columns, cells[{ row, column, text }] }
evidence[]                 { id, documentId, source, text?, location { pageNumber?, bbox?, blockId?, tableId? } }
warnings[] / errors[]      { code, message, stage, pageNumber? } / { code, message, stage, recoverable }
processing                 { startedAt, completedAt, durationMs, stages[{ name, status, durationMs }] }
```
