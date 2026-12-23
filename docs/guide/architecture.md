# Architecture

```text
Browser (apps/web · React + Vite + Tailwind)
   │  /api/v1/*   local: VITE_API_URL → :3001 · Vercel: same domain
   ▼
Express 5 API (apps/api)
   ├── routes    src/documents/documents.routes.ts   upload, results, files, verify, reprocess
   ├── jobs      src/jobs/jobs.routes.ts             list, get, retry jobs
   ├── ai        src/ai/ai.routes.ts, ai.service.ts  /api/v1/ai/* operations and AiExecution log
   ├── audit     src/audit/audit.routes.ts, audit.service.ts, audit.store.ts
   │                                                 /api/v1/audit/*: configs (AuditConfig, AuditConfigVersion), runs (AuditRun)
   ├── service   src/documents/documents.service.ts  dedupe, ingest, process, reprocess, retry
   ├── worker    src/jobs/job.worker.ts              claim → run → retry with backoff → fail
   ├── store     src/documents/document.store.ts     MongoDB collection "Document"
   ├── jobStore  src/jobs/job.store.ts               MongoDB collection "Job" (atomic claim)
   ├── files     src/documents/file.storage.ts       MongoDB GridFS bucket "originals"
   ├── validate  src/validation.ts                   Zod schemas → 400 VALIDATION_ERROR
   ├── engine    packages/document-engine (depends on packages/shared-types)
   │              ├── src/parsers        file-type, pdfjs-dist, mammoth, sharp
   │              ├── src/ocr            tesseract.js
   │              ├── src/layout         lines → headings/lists/paragraphs, gap-based tables
   │              ├── src/evidence       ev_<uuid> refs with page/bbox locations
   │              └── src/normalization  NormalizedDocument, deriveStatus()
   ├── aiEngine  packages/ai-engine (depends on packages/shared-types)
   │              ├── src/providers      AiProvider, OpenAiAgentsProvider, MockAiProvider
   │              ├── src/prompts        PROMPT_REGISTRY (versioned) + context serializer
   │              ├── src/schemas        Zod v4 output schemas + evidence ID filter
   │              └── src/engine.ts      classify, extract, summarize, qa, compare, analyze
   └── audit     packages/audit-engine (depends on packages/shared-types; no AI calls, no I/O)
                  ├── src/rules          field resolution, value parsing, one evaluator per rule type
                  ├── src/config         Zod config schema, rule versioning, templates
                  ├── src/engine.ts      evaluateAudit(): rules → findings → summary
                  └── src/summary.ts     outcome aggregation · src/review.ts  human review

Entrypoints: apps/api/src/main.ts (local server, starts the poll loop) · api/index.ts (Vercel function)
```
