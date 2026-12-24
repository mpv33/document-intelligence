# M5 · Document Extraction Engine

[← M4 · Documents & Jobs](./m04-documents-jobs.md) · [Guide index](../README.md) · [M6 · AI Engine & Custom Fields →](../04-ai-and-audit/m06-ai-engine-custom-fields.md)

| | |
|---|---|
| **Owns** | Turning file bytes into the `NormalizedDocument` (raw JSON): detection, parsing, OCR, layout, tables, evidence, normalization |
| **Source** | `packages/document-engine/src/` — `parsers/` (file-type, pdfjs-dist, mammoth, sharp), `ocr/` (tesseract.js), `layout/`, `evidence/`, `normalization/` (`deriveStatus()`) |
| **Called by** | `DocumentsService.processDocument()` in [M4](./m04-documents-jobs.md) |
| **Output used by** | Raw JSON endpoint, [M6](../04-ai-and-audit/m06-ai-engine-custom-fields.md) custom fields, [M7](../04-ai-and-audit/m07-ai-audit.md) AI audit |

The engine is a pure library: no HTTP and no database. `createDocumentEngine({ config: { maxSizeBytes, ocrEnabled } })` returns an object with `process({ documentId, file })` and `terminate()` (stops OCR workers on shutdown).

## LLD · Document engine pipeline

`packages/document-engine`. A failing stage records an error and the pipeline continues, so partial results are kept.

```mermaid
flowchart LR
    in(["buffer, filename,<br/>declared MIME"]) --> s1["1. Ingestion<br/>size limit, checksum"]
    s1 --> s2["2. Detection<br/>magic bytes"]
    s2 --> s3["3. Parsing<br/>pdfjs-dist, mammoth,<br/>sharp, text/CSV/HTML"]
    s3 --> s4["4. Scan detection<br/>pages with no text layer"]
    s4 --> s5{"Scanned page<br/>or image?"}
    s5 -->|yes| s6["5. OCR<br/>tesseract.js"]
    s5 -->|no| s7
    s6 --> s7["6. Layout<br/>blocks, headings, tables"]
    s7 --> s8["7. Evidence<br/>ev_ ids, page, bbox"]
    s8 --> s9["8. Normalization<br/>dates, amounts, metadata"]
    s9 --> out(["NormalizedDocument<br/>pages, text, tables, evidence,<br/>warnings, errors, stage timings"])
```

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

## PDF worker on serverless

pdf.js loads `pdfjs-dist/legacy/build/pdf.worker.mjs` with a dynamic import that bundlers can't see. `parsers/pdf-parser.ts` preloads the worker module onto `globalThis.pdfjsWorker` so pdf.js uses it directly, and `vercel.json` ships the file with `includeFiles`. Without both, Vercel fails with `Setting up fake worker failed: Cannot find module …/pdf.worker.mjs`.

---

[← M4 · Documents & Jobs](./m04-documents-jobs.md) · [Guide index](../README.md) · [M6 · AI Engine & Custom Fields →](../04-ai-and-audit/m06-ai-engine-custom-fields.md)
