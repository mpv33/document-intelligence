# Technical Guide — Platform Developer

**Live:** [document-intelligence-m.vercel.app](https://document-intelligence-m.vercel.app/) · **API docs:** `/api/v1/docs` (Swagger UI) · **OpenAPI:** `/api/v1/openapi.json`

The guide is split into modules, one per part of the platform. Each module lists what it owns, its source files, endpoints, and collections, then explains how it works with HLD/LLD diagrams (Mermaid; open the markdown preview with `Cmd+Shift+V`).

**Reading order:** M1 for the big picture, then follow a request: M2 → M3 → M4 → M5 → M6 → M7. M8–M11 cover integrations and the frontend; M12–M15 are reference.

## Modules

| # | Module | Covers | Diagrams |
|---|---|---|---|
| M1 | [Platform Architecture](./01-architecture/m01-platform-architecture.md) | Monorepo, startup and dependency wiring, module pattern, error format, source tree | HLD: system context, deployment, layers, end-to-end flow · LLD: module map, class diagram |
| M2 | [Authentication, Sessions & Accounts](./02-auth-and-access/m02-authentication-accounts.md) | The auth gate, sign-up, login, session JWT, CSRF, logout/revocation, orgs, invites, super admin | Middleware pipeline, auth gate decision flow, sign-up/login sequence |
| M3 | [API Keys, Scopes, Rate Limiting & Tenancy](./02-auth-and-access/m03-api-keys-access-control.md) | Key format and hashing, scopes, rotation, revocation, usage metering, rate limiter, org isolation | API key lifecycle sequence |
| M4 | [Documents & Processing Jobs](./03-documents-and-extraction/m04-documents-jobs.md) | Upload, dedupe, GridFS, MongoDB job queue, leases, retries, reprocess, file serving | Upload and job sequence, document and job state machines |
| M5 | [Document Extraction Engine](./03-documents-and-extraction/m05-extraction-engine.md) | 8 stages, OCR, tables, evidence, status rules, `NormalizedDocument` contract, pdf worker on Vercel | Engine pipeline |
| M6 | [AI Engine & Custom Fields](./04-ai-and-audit/m06-ai-engine-custom-fields.md) | Providers, versioned prompts, Zod validation, prompt-injection fencing, grounding, context trimming, custom fields, 85% review, suggestions, saved prompts | Custom fields sequence |
| M7 | [AI Audit](./04-ai-and-audit/m07-ai-audit.md) | Checklist planning, code-computed comparisons, judgement checks, outcome rules, finding review, templates | AI audit sequence, outcome rules |
| M8 | [Events & Webhooks](./05-integrations-and-web/m08-events-webhooks.md) | Event bus, HMAC signatures, SSRF policy, retries, delivery log | Webhook delivery sequence |
| M9 | [TypeScript SDK](./05-integrations-and-web/m09-sdk.md) | Client design, auth headers, typed errors, retry policy, polling | Retry decision flow |
| M10 | [MCP Server](./05-integrations-and-web/m10-mcp.md) | 7 tools, hosted HTTP and local stdio, read-only mode, reuse of API security | Hosted MCP tool call sequence |
| M11 | [Web App & Workspace](./05-integrations-and-web/m11-web-workspace.md) | Client router, browser sign-in, workspace sections and their endpoints, demo mode | Frontend structure |
| M12 | [Data Model](./06-reference/m12-data-model.md) | Every collection, owner module, indexes, ID conventions | ER diagram |
| M13 | [API Reference](./06-reference/m13-api-reference.md) | Every `/api/v1` endpoint, quickstart curl, validation, error codes | — |
| M14 | [Operations & Deployment](./06-reference/m14-operations-deployment.md) | Commands, tests, configuration, logging, Vercel, limits | — |
| M15 | [Design Decisions & Interview Guide](./06-reference/m15-design-decisions.md) | Key decisions and alternatives, interview Q&A, honest limitations | — |
