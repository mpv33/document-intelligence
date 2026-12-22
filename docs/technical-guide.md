# Technical Guide — Milestone 1 (Document Core)

## 1. Architecture

```text
Browser (apps/web · React + Vite + Tailwind :5173)
   │  /api/v1/* (Vite proxy)
   ▼
Express 5 API (apps/api :3001)
   ├── routes    src/documents/documents.routes.ts   multer memory upload, 25 MB limit
   ├── service   src/documents/documents.service.ts  ingest, async process, save result
   ├── store     src/documents/document.store.ts     MongoDB Atlas, collection "Document"
   └── engine    packages/document-engine (depends on packages/shared-types)
                   ├── src/parsers        file-type, pdfjs-dist, mammoth, sharp
                   ├── src/ocr            tesseract.js
                   ├── src/layout         lines → headings/lists/paragraphs, gap-based tables
                   ├── src/evidence       ev_<uuid> refs with page/bbox locations
                   └── src/normalization  NormalizedDocument, deriveStatus()
```

## 2. Processing Flow

```text
POST /api/v1/documents (field "file")
  ├─► save record { status: "queued" } → return 201
  └─► async: status "processing" → DocumentEngine.process()
        1. ingestion       non-empty, ≤ 25 MB
        2. detection       MIME from bytes (file-type), fallback to extension
        3. parsing         PDF (pdfjs-dist) | DOCX (mammoth) | image (sharp)
        4. scan-detection  page is scanned if embedded text < 24 chars
        5. ocr             render PDF page (@napi-rs/canvas) or use image → tesseract.js
        6. layout          text items → blocks; column-gap tables
        7. evidence        ev_<uuid> refs for metadata, pages, blocks, tables
        8. normalization   join text, durations, deriveStatus()
      → save NormalizedDocument + final status

Web: poll GET /documents/:id every 800 ms while queued/processing,
     then GET /documents/:id/result
```

Each stage is recorded in `processing.stages` with its status and duration. A failing stage adds an error and processing continues, so partial output is kept.

## 3. Status Rules (`deriveStatus`)

| Errors | Extracted text | Status |
|---|---|---|
| None | Yes | `completed` |
| None | No | `failed` |
| Any | Yes | `partial` |
| Fatal | No | `failed` |

## 4. Output Contract (`NormalizedDocument`)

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

## 5. API

Base URL `http://localhost:3001/api/v1`. Responses are `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`.

| Method | Path | Status | Behavior |
|---|---|---|---|
| `GET` | `/health` | 200 | `{ status, milestone, maxSizeBytes }` |
| `POST` | `/documents` | 201 | Multipart `file` (≤ 25 MB). Starts async processing. |
| `GET` | `/documents` | 200 | List, newest first, without `result` |
| `GET` | `/documents/:id` | 200 | One record, without `result` |
| `GET` | `/documents/:id/result` | 200 | `NormalizedDocument`. 409 while still processing. |
| `GET` | `/documents/:id/file` | 200 | Original file (GridFS). Inline for PDF/images, attachment otherwise. `?download=1` forces download. 404 `ORIGINAL_NOT_STORED` if missing. |
| `GET` | `/documents/:id/verify` | 200 | Recomputes SHA-256 of the stored original and compares it with the result checksum. 409 while processing. |
| `DELETE` | `/documents/:id` | 200 | Delete record, result and original |

```bash
curl -F "file=@invoice.pdf" http://localhost:3001/api/v1/documents
curl http://localhost:3001/api/v1/documents/<id>
curl http://localhost:3001/api/v1/documents/<id>/result
curl http://localhost:3001/api/v1/documents/<id>/verify
```

Accepted: PDF, DOCX, PNG, JPEG, WebP, TIFF, GIF. Unsupported files are accepted at upload and marked `failed` with `UNSUPPORTED_FILE_TYPE`.

### Error codes

| HTTP | Code | Cause |
|---|---|---|
| 400 | `FILE_REQUIRED`, `UPLOAD_ERROR` | No `file` field, or bad multipart |
| 404 | `NOT_FOUND`, `ROUTE_NOT_FOUND` | Unknown ID or route |
| 409 | `RESULT_NOT_READY` | Result requested before processing finished |
| 413 | `FILE_TOO_LARGE` | Over `MAX_FILE_SIZE_BYTES` |
| 500 | `INTERNAL_ERROR` | Unhandled error |

Engine codes (in `result.errors` / `result.warnings`): fatal `EMPTY_FILE`, `FILE_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE`, `INGESTION_FAILED`, `DETECTION_FAILED`, `PARSING_FAILED`; recoverable `SCAN_DETECTION_FAILED`, `OCR_FAILED`, `LAYOUT_FAILED`, `EVIDENCE_FAILED`, `PROCESSING_FAILED`; warnings `SCANNED_PAGE_DETECTED`, `PDF_RENDER_FAILED`, `OCR_SKIPPED`.

## 6. Tests and Commands

| Command | Does |
|---|---|
| `npm run setup` | Install deps, build packages |
| `npm run dev` | Build packages, run API (:3001) and Web (:5173) |
| `npm run dev -w api` / `-w web` | Run one side only |
| `npm test` | Build packages, run Vitest (39 tests) |
| `npm run build` | Build packages, API, Web |

| Test file | Covers |
|---|---|
| `tests/document-engine.test.ts` | End-to-end engine: text PDF, DOCX tables, OCR, unsupported file |
| `tests/api/documents.api.test.ts` | Routes via `createApp()` with `InMemoryDocumentRepository` |
| `tests/unit/mime.test.ts` | Magic bytes, extension fallback |
| `tests/unit/layout.test.ts` | Block types, table detection, DOCX tables |
| `tests/unit/evidence.test.ts` | `ev_` IDs, page lookup, bbox union |
| `tests/unit/normalization.test.ts` | `deriveStatus`, text joining, normalization |

Fixtures are generated in memory (`tests/helpers.ts`).

## 7. Logging and Config

Logs are JSON lines on stdout (warn and error on stderr). Level comes from `LOG_LEVEL` (`debug`, `info`, `warn`, `error`, `silent`).

Events: `api_started`, `api_shutdown`, `api_failed_to_start`, `http_request`, `upload_rejected`, `document_uploaded`, `document_processing_started`, `document_processing_finished`, `document_engine_failed`, `document_processing_crashed`, `unhandled_error`.

`apps/api/.env`:

| Variable | Default | Purpose |
|---|---|---|
| `MONGO_URI` | — | MongoDB Atlas URI (`DATABASE_URL` also accepted) |
| `PORT` | `3001` | API port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `OCR_ENABLED` | `true` | `false` skips OCR |
| `MAX_FILE_SIZE_BYTES` | `26214400` | Upload limit (25 MB) |
| `LOG_LEVEL` | `info` | Log threshold |

## 8. Limits

- Processing runs in-process. There is no queue or retry yet (Milestone 2).
- Uploads are held in memory during processing and not stored as files. MongoDB keeps the record and result.
- Table detection is heuristic (column gaps over 28 px across at least 2 rows).
