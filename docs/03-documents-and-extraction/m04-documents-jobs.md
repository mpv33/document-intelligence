# M4 · Documents & Processing Jobs

[← M3 · API Keys & Access Control](../02-auth-and-access/m03-api-keys-access-control.md) · [Guide index](../README.md) · [M5 · Extraction Engine →](./m05-extraction-engine.md)

| | |
|---|---|
| **Owns** | Upload, SHA-256 dedupe, original file storage, the MongoDB-backed job queue, retries and leases, reprocessing, file serving, integrity check |
| **Source** | `apps/api/src/modules/documents/*` (`documents.service.ts`, `documents.routes.ts`, `file.storage.ts`), `apps/api/src/modules/jobs/*` (`job.worker.ts`, `job.mongo-repository.ts`, `job.errors.ts`) |
| **Endpoints** | `GET/POST /documents`, `GET/DELETE /documents/:id`, `GET /documents/:id/result`, `GET /documents/:id/file`, `GET /documents/:id/verify`, `POST /documents/:id/reprocess`, `GET /jobs`, `GET /jobs/:id`, `POST /jobs/:id/retry` |
| **Collections** | `Document`, `Job`, GridFS bucket `originals` |
| **Depends on** | [M3](../02-auth-and-access/m03-api-keys-access-control.md) (tenancy), [M5](./m05-extraction-engine.md) (engine), [M8](../05-integrations-and-web/m08-events-webhooks.md) (events) |

## Documents and the processing pipeline (modules `documents` + `jobs`)

Files: `modules/documents/documents.service.ts`, `documents.routes.ts`, `file.storage.ts`, `modules/jobs/job.worker.ts`, `job.mongo-repository.ts`.

### Upload: `POST /documents` (multipart field `file`)

```text
multer (memory storage, 5 MB limit)
DocumentsService.ingest(file, orgId, userId)
  1. checksum = sha256(bytes)
  2. same checksum already in this org? → return the existing record (dedupe)
  3. store the original in GridFS bucket "originals" under id doc_<uuid>
  4. insert Document { status: 'queued', orgId, uploadedBy, checksum, … }
     (if the insert fails, the stored file is deleted again)
  5. insert Job { status: 'queued', attempts: 0, maxAttempts: 3, runAt: now }
  6. on Vercel only: run due jobs now (worker.drain())
  → 201 with the document record
```

### The job worker (`JobWorker`)

A queue built on MongoDB, with no extra infrastructure:

- **Claiming a job** is one atomic `findOneAndUpdate`:
  ```js
  filter: { $or: [ { status: 'queued',  runAt: { $lte: now } },
                   { status: 'running', lockedUntil: { $lte: now } } ] }   // expired lease = crashed worker
  update: { $set: { status: 'running', lockedUntil: now + 2 min }, $inc: { attempts: 1 } }
  sort:   { runAt: 1 }
  ```
  Because it's atomic, two workers can never claim the same job.
- **Success:** job → `succeeded`.
- **Retryable failure** (e.g. a storage outage): back to `queued` with exponential backoff `1 s × 2^(attempts−1)`.
- **`NonRetryableError`** (e.g. `ORIGINAL_NOT_STORED`) or attempts exhausted: job → `failed`, and the document gets a failed result explaining why.
- **Modes:** `start(500 ms)` polls forever (local), `drain()` runs everything due right now (Vercel, where the function freezes after the response).

### Processing a document: `DocumentsService.processDocument(id)`

Loads the original from GridFS, sets status `processing`, and calls the document engine. The engine runs 8 stages: ingestion → type detection (magic bytes) → parsing (pdfjs-dist / mammoth / sharp) → scanned-page detection → OCR (tesseract.js) → layout & tables → evidence (`ev_<uuid>` with page and position) → normalization. A failing stage records an error and processing continues, so partial results are kept. Details: [M5 · Extraction Engine](./m05-extraction-engine.md).

The `NormalizedDocument` is saved on the document record, and the service publishes `document.processed` or `document.failed` on the event bus.

### Other document routes

| Route | What it does |
|---|---|
| `GET /documents` | Org's documents, newest first; total in `X-Total-Count`. |
| `GET /documents/:id/result` | The raw extraction JSON. `409` while processing. No LLM involved. |
| `GET /documents/:id/file` | Streams the original. Inline for PDF/images, download otherwise; sent with `Content-Security-Policy: sandbox`. |
| `GET /documents/:id/verify` | Re-hashes the stored original and compares it with the processed checksum (tamper check). |
| `POST /documents/:id/reprocess` | New job; `409 JOB_ALREADY_ACTIVE` if one is queued or running. |
| `DELETE /documents/:id` | Deletes the record, the GridFS file, and its jobs. |
| `GET /jobs?documentId=…`, `POST /jobs/:id/retry` | Inspect jobs; retry a failed job with a fresh attempt budget. |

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

Local: `main.ts` polls for due jobs every 500 ms. Vercel: `DocumentsService` runs due jobs before the response, because functions stop after responding. Retries scheduled for later run only when another request triggers the worker (see [M14 · Limits](../06-reference/m14-operations-deployment.md#limits)).

## LLD · Upload and job processing

```mermaid
sequenceDiagram
    autonumber
    participant Cl as Client
    participant R as documents.routes
    participant S as DocumentsService
    participant F as GridFS originals
    participant D as Document collection
    participant J as Job collection
    participant W as JobWorker
    participant E as document-engine
    participant B as EventBus

    Cl->>R: POST /documents (multipart file)
    R->>R: multer memory storage, 5 MB limit
    R->>S: ingest(file, orgId, userId)
    S->>S: checksum = sha256(bytes)
    S->>D: findByChecksum(checksum, orgId)
    alt duplicate in same org
        S-->>R: existing record
    else new content
        S->>F: put(doc_uuid, bytes)
        S->>D: insert {status: queued, orgId, checksum}
        S->>J: insert {status: queued, attempts: 0, maxAttempts: 3, runAt: now}
        opt running on Vercel
            S->>W: drain() before responding
        end
        S-->>R: record
    end
    R-->>Cl: 201 {success, data}

    loop every 500 ms (local) or drain() (Vercel)
        W->>J: findOneAndUpdate queued and due, OR running with expired lease<br/>set running, lockedUntil = now + 2 min, attempts + 1
        J-->>W: claimed job (or none)
        W->>S: processDocument(documentId)
        S->>F: get original
        S->>D: status = processing
        S->>E: process(buffer, filename, mimeType)
        E-->>S: NormalizedDocument
        S->>D: saveResult (status completed / partial / failed)
        S->>B: publish document.processed or document.failed
        alt success
            W->>J: status = succeeded
        else retryable error and attempts < max
            W->>J: status = queued, runAt = now + 1s x 2^(attempts-1)
        else non-retryable or out of attempts
            W->>J: status = failed, lastError
            W->>S: markDocumentFailed (failed result + event)
        end
    end

    Cl->>R: GET /documents/:id (poll every 800 ms in the UI)
    R-->>Cl: status completed
```

## LLD · Document and job state machines

**Document status**

```mermaid
stateDiagram-v2
    [*] --> queued: upload accepted
    queued --> processing: worker claims job
    processing --> completed: all stages ok
    processing --> partial: some stages failed, content kept
    processing --> failed: no usable content
    processing --> queued: retryable error, backoff
    completed --> queued: reprocess
    partial --> queued: reprocess
    failed --> queued: reprocess or job retry
    completed --> [*]: delete
    partial --> [*]: delete
    failed --> [*]: delete
```

**Job status**

```mermaid
stateDiagram-v2
    [*] --> queued: created with attempts = 0
    queued --> running: claimNext, attempts + 1, lease 2 min
    running --> succeeded: processDocument ok
    running --> queued: retryable error and attempts < maxAttempts
    running --> failed: NonRetryableError or attempts exhausted
    running --> running: lease expired, reclaimed by another worker
    failed --> queued: manual retry, attempts reset
    succeeded --> [*]
```

---

[← M3 · API Keys & Access Control](../02-auth-and-access/m03-api-keys-access-control.md) · [Guide index](../README.md) · [M5 · Extraction Engine →](./m05-extraction-engine.md)
