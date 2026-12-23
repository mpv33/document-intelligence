# Architecture

```text
Browser (apps/web · React + Vite + Tailwind)
   │  /api/v1/*   local: VITE_API_URL → :3001 · Vercel: same domain
   ▼
Express 5 API (apps/api)
   │  src/
   │   ├── main.ts           local server bootstrap (starts the job poll loop)
   │   ├── app.ts            Express app factory: middleware + route mounting
   │   ├── container.ts      composition root: Mongo connection, repositories, services
   │   ├── config/           non-secret settings; secrets come from .env
   │   ├── core/             database, http-error, validation (Zod → 400), logger, event-bus
   │   ├── middleware/       auth (keys, sessions, super admin), rate-limiter, request-logger, error-handler
   │   ├── openapi/          hand-written OpenAPI 3.0 spec, one file per resource group
   │   └── modules/<feature>/  <name>.routes.ts · <name>.service.ts
   │                           <name>.repository.ts (interface + in-memory) · <name>.mongo-repository.ts
   │        ├── accounts   /auth/*, /orgs/current/*: users, orgs, memberships, invites, session JWT
   │        ├── admin      /admin/*: platform super admin overview
   │        ├── documents  upload, results, files, verify, reprocess; GridFS bucket "originals"
   │        ├── jobs       list, get, retry; worker claims → runs → retries with backoff (collection "Job")
   │        ├── ai         /ai/* operations and AiExecution log
   │        ├── audit      /audit/*: configs (AuditConfig, AuditConfigVersion), runs (AuditRun)
   │        ├── agents     /agents/*: workflows, runs, human approval, cancel (collection "agent_runs")
   │        ├── developer  /developer/* & /me: API keys and usage (collections "api_keys", "api_key_usage")
   │        └── webhooks   /webhooks/*: signed delivery with retries (collections "webhook_endpoints", "webhook_deliveries")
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
   ├── audit     packages/audit-engine (depends on packages/shared-types; no AI calls, no I/O)
   │              ├── src/rules          field resolution, value parsing, one evaluator per rule type
   │              ├── src/config         Zod config schema, rule versioning, templates
   │              ├── src/engine.ts      evaluateAudit(): rules → findings → summary
   │              └── src/summary.ts     outcome aggregation · src/review.ts  human review
   ├── agents    packages/agent-engine (specialist roles, ToolRegistry, builtin workflows, AgentWorkflowRunner)
   ├── webhooks  packages/webhook-engine (HMAC-SHA256 DI-Signature signing/verification, SSRF URL policy)
   ├── sdk       packages/sdk (document-intelligence-sdk: typed fetch client, retries, waitForDocument)
   └── mcp       apps/mcp-server (stdio MCP server built on the SDK; 13 tools, read-only mode)

Entrypoints: apps/api/src/main.ts (local server, starts the poll loop) · api/index.ts (Vercel function). Both build services through createContainer().
```
