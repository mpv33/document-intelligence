
# Development-Focused Business Requirements Document

**Project:** Document Intelligence & Agentic Audit Platform  
**Document Type:** Development-Focused BRD  
**Version:** 3.0  
**Status:** Current implementation baseline + next-release roadmap  
**Approach:** Milestone-driven, incremental development

---

## 1. Project Objective

Build a modular, API-first, domain-independent platform that processes documents, extracts structured information, performs AI-powered analysis, executes configurable audits, orchestrates agent workflows, and exposes capabilities through a web workspace, REST APIs, TypeScript SDK, MCP tools, and signed webhooks.

The platform supports multi-tenant accounts, developer access management, and platform-level governance.

This BRD documents:

- Implemented capabilities and their repository locations.
- Technical architecture and technology choices.
- Functional requirements and acceptance criteria.
- Known implementation gaps.
- Planned development priorities and release scope.

**Status terminology**

- **Implemented:** Functionality exists in the current codebase.
- **Partially implemented:** Core functionality exists, but identified requirements remain open.
- **Planned:** Not yet implemented; included in the development roadmap.

## 2. Development Principles

1. Build reusable TypeScript packages with clear responsibilities; applications compose them.
2. Keep document processing independent of AI providers.
3. Maintain one canonical normalized document model (`NormalizedDocument`) consumed by AI, audit, and agents.
4. Separate deterministic validation from AI-generated analysis.
5. Preserve evidence references (`ev_<uuid>`) for extracted values, AI statements, and audit findings.
6. Execute long-running operations asynchronously with retry support.
7. Keep external providers behind replaceable adapters.
8. Ensure REST, SDK, MCP, and web interfaces use shared platform services.
9. Build security, logging, and automated testing into every milestone.
10. Avoid hardcoded industry-specific document types, schemas, and rules.
11. Enforce organization-level data isolation across all tenant-owned resources.
12. Preserve version information for schemas, prompts, models, configurations, rules, and workflows.

## 3. Implementation Status

| # | Milestone | Current status |
|---:|---|---|
| 1 | Document Core | Implemented |
| 2 | Document Intelligence API | Implemented |
| 3 | Generative AI Engine | Implemented |
| 4 | Configurable Audit Engine | Implemented |
| 5 | Agentic AI Engine | Implemented |
| 6 | Developer Platform | Implemented; quotas and CI/CD open |
| 7 | Web Workspace, Accounts & Governance | Implemented; AI/audit/agent tenancy open |
| 8 | Tenant Isolation & Production Readiness | Planned |

The first seven milestones represent the current implemented product baseline, subject to the explicitly documented gaps.

## 4. Development Milestones

### Milestone 1 — Document Core

**Status: Implemented**

**Objective:** Build a reusable engine that converts uploaded files into normalized, evidence-linked documents.

**Implemented scope**

1. Document ingestion with configurable file-size limit (5 MB default) and empty-file rejection.
2. MIME detection from file bytes using `file-type`, with extension fallback.
3. Parser abstraction through a common `DocumentParser` interface.
4. PDF parsing using `pdfjs-dist`.
5. DOCX parsing using `mammoth`.
6. Image support for PNG, JPEG, WebP, TIFF, and GIF using `sharp`.
7. Scanned-page detection using embedded character count.
8. OCR fallback using `tesseract.js`.
9. PDF page rendering for OCR using `@napi-rs/canvas`.
10. Layout analysis for headings, lists, paragraphs, and column-gap-based table detection.
11. Evidence generation for metadata, pages, blocks, and tables.
12. Evidence references with page and bounding-box locations where available.
13. Normalization into `NormalizedDocument`.
14. Processing status derivation: `completed`, `partial`, or `failed`.
15. Per-stage processing status, duration, and error tracking.
16. SHA-256 checksum for deduplication and integrity verification.

**Repository packages**

- `packages/document-engine`
- `packages/evidence-engine`
- `packages/shared-types`

**Acceptance criteria**

- Supported formats are processed successfully.
- Invalid, empty, and unsupported files are reported safely.
- Text and available metadata are extracted.
- Scanned content triggers OCR.
- Output follows the `NormalizedDocument` contract.
- Evidence references retain source-location information where available.
- Partial results are preserved when an individual processing stage fails.

### Milestone 2 — Document Intelligence API

**Status: Implemented**

**Objective:** Expose document processing through a versioned REST API.

**Implemented scope**

1. Express 5 API under `/api/v1`.
2. Consistent `{ success, data | error }` response envelope.
3. Zod request validation.
4. Document upload, list, get, result, file download, verification, reprocess, and delete endpoints.
5. Organization-scoped checksum deduplication.
6. Original file storage in MongoDB GridFS through a `FileStorage` abstraction.
7. MongoDB-backed processing job queue.
8. Job leasing and retry with exponential backoff.
9. Worker recovery through expired lease reclamation.
10. Job listing, status retrieval, and manual retry.
11. Reprocess conflict protection for queued or running jobs.
12. OpenAPI 3.0 specification and Swagger UI.
13. Local server and Vercel serverless execution modes.

**Repository locations**

- `apps/api/src/modules/documents`
- `apps/api/src/modules/jobs`
- `apps/api/src/openapi`
- `apps/api/src/core`

**Acceptance criteria**

- Documents can be uploaded through REST APIs.
- Processing executes asynchronously in the local server mode.
- Job status, results, and errors are retrievable.
- Failed jobs can be retried safely.
- Duplicate files are detected within the uploading organization.
- API responses and errors follow a consistent contract.

### Milestone 3 — Generative AI Engine

**Status: Implemented**

**Objective:** Provide configurable, evidence-grounded AI capabilities using normalized documents.

**Implemented scope**

1. Provider abstraction through `AiProvider`.
2. OpenAI Agents SDK provider integration.
3. Deterministic mock provider when no OpenAI API key is configured.
4. Configurable model selection with `gpt-4o-mini` as the default.
5. Provider error and schema-validation retries.
6. Document classification.
7. User-defined structured extraction.
8. Document summarization.
9. Document question answering.
10. Document analysis.
11. Multi-document comparison.
12. Zod v4 output schemas.
13. Evidence-ID filtering.
14. Versioned prompt registry.
15. AI execution logging with model, prompt version, timing, and usage metadata.

**Repository locations**

- `packages/ai-engine`
- `apps/api/src/modules/ai`

**Acceptance criteria**

- AI operations consume normalized documents rather than raw files wherever possible.
- Extraction supports configurable user-defined schemas.
- Generated outputs are schema-validated.
- Evidence references point only to existing document evidence.
- Extracted facts and AI-generated inferences remain distinguishable.
- Model and prompt versions are recorded.
- Provider failures are handled without crashing the application.

### Milestone 4 — Configurable Audit Engine

**Status: Implemented**

**Objective:** Build an extensible audit engine combining deterministic rules and AI-assisted checks.

**Implemented scope**

1. Audit configuration management.
2. Zod-based configuration validation.
3. Configuration version history.
4. Optimistic concurrency through `expectedVersion`.
5. Eight supported rule types:
   - `required_field`
   - `completeness`
   - `cross_field`
   - `numeric_range`
   - `date_range`
   - `text_pattern`
   - `field_format`
   - `ai_anomaly`
6. Built-in document quality, invoice, and contract templates.
7. Deterministic rule evaluation through `evaluateAudit()`.
8. AI-assisted rules with separate outcome classification.
9. AI execution skipping through `skipAi`.
10. Evidence-linked findings.
11. Finding severity, explanation, and review status.
12. Per-rule outcomes: `passed`, `failed`, `skipped`, `error`.
13. Aggregated outcomes: `passed`, `passed_with_findings`, `incomplete`, `failed`.
14. Human review of individual findings.
15. Audit run configuration and rule-version snapshots.

**Repository locations**

- `packages/audit-engine`
- `apps/api/src/modules/audit`

**Acceptance criteria**

- Audit configurations can be created without modifying application code.
- Deterministic checks produce reproducible results.
- AI-assisted findings are distinguishable from deterministic findings.
- Findings contain evidence references, severity, explanation, and review status.
- Audit runs retain the configuration and rules used at execution time.
- Individual findings can be reviewed and updated.

### Milestone 5 — Agentic AI Engine

**Status: Implemented**

**Objective:** Introduce agents that coordinate document understanding, AI operations, and audit workflows through approved platform tools.

**Implemented scope**

1. Specialist agents:
   - Document Understanding Agent
   - Classification Agent
   - Extraction Agent
   - Completeness Agent
   - Consistency Agent
   - Anomaly Agent
   - Audit Findings Agent
2. Tool registry through `ToolRegistry`.
3. Controlled access to platform tools.
4. Workflow execution through `AgentWorkflowRunner`.
5. Sequential workflow steps.
6. Parallel workflow steps.
7. Conditional workflow execution.
8. Per-step retry support.
9. Execution cancellation.
10. Human approval checkpoints.
11. Pause and resume workflow execution.
12. Built-in workflows:
    - `full-document-audit`
    - `quick-triage`
    - `human-reviewed-extraction`
13. Persisted execution records.
14. Step statuses, tool calls, results, errors, timing, and version tracking.
15. Agent workflow APIs for listing, starting, approving, rejecting, and cancelling runs.

**Repository locations**

- `packages/agent-engine`
- `apps/api/src/modules/agents`

**Acceptance criteria**

- Agents invoke only registered platform tools.
- Agents cannot access repositories or databases directly.
- Workflow steps can pass results to subsequent steps.
- Sequential, parallel, and conditional execution work.
- Failed steps retry according to policy.
- Human approval pauses and resumes configured workflows.
- Execution traces capture operational information without storing hidden chain-of-thought.

### Milestone 6 — Developer Platform

**Status: Implemented; quotas and CI/CD remain open**

**Objective:** Expose platform capabilities to external developers and AI assistants.

#### A. API keys and access control

Implemented:

- API key creation, listing, revocation, and rotation.
- Hashed API key storage.
- Organization-bound API keys.
- `read`, `write`, and `admin` scopes.
- Scope enforcement at the authentication gate.
- Rate limiting: 120 requests per minute per API key, user, or client IP.
- `Retry-After` response header for rate-limit errors.
- Per-key daily usage metering for reads, writes, and errors.

#### B. TypeScript SDK

Package: `packages/sdk`  
Package name: `document-intelligence-sdk`

Implemented:

- Typed document operations.
- Job management.
- AI operations.
- Audit operations.
- Agent workflow operations.
- Webhook management.
- Developer key management.
- Typed `DocumentIntelligenceError`.
- Automatic retries.
- `waitForDocument` and `waitForRun` helpers.
- Webhook signature verification.

#### C. MCP Server

Implemented:

- Hosted MCP endpoint: `/api/v1/mcp`.
- Streamable HTTP transport.
- Local stdio server in `apps/mcp-server`.
- API-key authentication.
- 13 MCP tools:
  - `whoami`
  - `list_documents`
  - `get_document`
  - `get_document_result`
  - `list_agent_workflows`
  - `get_agent_run`
  - `upload_document`
  - `classify_document`
  - `summarize_document`
  - `ask_document`
  - `run_audit`
  - `start_agent_workflow`
  - `approve_agent_run`
- Read-only mode enforced through API-key scopes.
- MCP requests use the normal API authentication, authorization, rate limiting, tenancy, and metering.

#### D. Webhooks and events

Implemented events:

- `document.processed`
- `document.failed`
- `audit.completed`
- `agent.run.waiting_approval`
- `agent.run.completed`
- `agent.run.failed`
- `webhook.test`

Implemented:

- Endpoint registration.
- Per-endpoint signing secrets.
- HMAC-SHA256 signatures.
- Timestamped `DI-Signature` header.
- SDK signature verification helper.
- Exponential-backoff retries.
- Delivery logs.
- SSRF protection against private and loopback targets unless explicitly allowed.

#### E. Developer experience

Implemented:

- Developer landing page at `/developers`.
- Developer documentation at `/docs`.
- Developer console at `/developer`.
- API key management.
- Usage information.
- Webhook management and delivery logs.
- Team management.
- REST, SDK, MCP, and webhook guides.
- Swagger UI and OpenAPI JSON.

**Repository locations**

- `apps/api/src/modules/developer`
- `apps/api/src/modules/webhooks`
- `apps/api/src/modules/mcp`
- `apps/mcp-server`
- `packages/sdk`
- `packages/webhook-engine`

**Acceptance criteria**

- External applications authenticate using scoped API keys.
- Keys can be rotated and revoked.
- SDK and MCP use shared platform services.
- Webhooks are signed, retried, and tracked.
- API usage is metered per key.
- Read-only keys cannot execute MCP write operations.

### Milestone 7 — Web Workspace, Multi-Tenant Accounts & Platform Governance

**Status: Implemented; AI, audit, and agent tenancy remain open**

**Objective:** Provide a public-facing web application with self-service accounts, organization tenancy, and platform-level administration.

#### A. Accounts and organizations

Implemented:

- User sign-up, sign-in, sign-out, and session retrieval.
- Organization creation and management.
- `org_admin` and `developer` roles.
- Member invitations and removal.
- Organization switching.
- Organization-scoped documents, API keys, and webhooks.
- Uploader tracking through `uploadedBy`.
- Rate limiting for sign-up, sign-in, and super admin sign-in.

#### B. Session security

Implemented:

- HttpOnly session cookies.
- SameSite Strict cookie policy.
- Secure cookies in production.
- Seven-day user sessions.
- Twelve-hour super admin sessions.
- Server-side token revocation.
- Session revocation on organization switching.
- CSRF origin validation for cookie-based state-changing requests and authentication operations.
- API-key authentication for non-browser clients.

#### C. Platform super admin

Implemented:

- Platform super admin authentication.
- `PLATFORM_SUPER_ADMIN_KEY`.
- Operator login endpoint.
- `X-Admin-Token` support for scripts.
- Cross-organization document visibility.
- Organization filtering.
- Platform overview.

The platform overview includes:

- Organization and user totals.
- Document and storage totals.
- API key and webhook totals.
- Request usage.
- Per-organization membership and activity.
- Per-user organization membership and upload information.
- Recent platform uploads.

#### D. Web application

Technology: React, Vite, Tailwind CSS.

Implemented pages and capabilities:

- Landing page.
- Sign-in and sign-up.
- Document workspace.
- Document upload and processing status.
- Document viewer for text, tables, layout, and evidence.
- Original file download and integrity verification.
- AI panel for classification, extraction, summarization, Q&A, and analysis.
- Audit builder and runner.
- Finding review.
- Agent workflow execution and approvals.
- Developer portal.
- Developer console.
- Platform administration tab.

**Repository locations**

- `apps/web`
- `apps/api/src/modules/accounts`
- `apps/api/src/modules/admin`
- `apps/api/src/middleware/auth.middleware.ts`

**Acceptance criteria**

- Users can create or join organizations.
- Organization members can manage their permitted resources.
- Regular users see only their organization's documents, keys, and webhooks.
- Identical files uploaded by different organizations remain separate.
- Super admins can view platform-wide information.
- Regular users cannot access platform administration.
- Logged-out session tokens are rejected.
- Cross-site cookie writes and authentication requests are rejected.
- AI, audit, and agent data isolation is a remaining requirement.

### Milestone 8 — Tenant Isolation & Production Readiness

**Status: Planned — Next development milestone**

**Objective:** Close outstanding security and operational gaps before onboarding untrusted external organizations and expanding production usage.

#### A. Organization isolation for AI, audit, and agents

**Priority: P0 — Critical**

Current gap:

- AI execution records are not organization-scoped.
- Audit configurations and runs are not organization-scoped.
- Agent runs are not organization-scoped.
- Knowing another organization's document ID could potentially allow operations against that document.

Planned scope:

1. Add `orgId` to AI execution records.
2. Add `orgId` to audit configurations and audit runs.
3. Add `orgId` to agent runs and associated execution records.
4. Validate document ownership before AI execution.
5. Validate document ownership before audit execution.
6. Validate document ownership before agent workflow execution.
7. Scope all relevant repository queries by organization.
8. Scope list, get, update, review, and execution endpoints.
9. Validate organization ownership for referenced evidence and related resources.
10. Add cross-organization authorization tests.
11. Review API, SDK, MCP, and web access paths for tenancy consistency.
12. Ensure organization switching cannot expose previously authorized resources.

**Acceptance criteria**

- Every tenant-owned AI, audit, and agent resource has organization ownership.
- A user cannot operate on another organization's document by guessing its ID.
- List and detail endpoints return only authorized organization data.
- Cross-organization references are rejected.
- API, SDK, MCP, and web requests enforce the same ownership rules.
- Automated tests verify both authorized and unauthorized access.
- Existing records are migrated or handled through an explicitly documented legacy-data policy.

#### B. Production CORS policy

**Priority: P1 — High**

Current gap:

- CORS origin is configured as `*`.

Planned scope:

- Restrict production origins to configured trusted web origins.
- Keep local development origins configurable.
- Validate behavior with credentialed requests.
- Ensure CORS configuration is consistent with CSRF protection.

**Acceptance criteria**

- Untrusted browser origins cannot access protected browser endpoints.
- Approved web origins continue to work.
- Production configuration does not rely on wildcard origins.

#### C. CI/CD pipeline

**Priority: P1 — High**

Current gap:

- Automated CI/CD pipeline is not configured.

Planned scope:

- Install dependencies.
- Run linting.
- Run TypeScript type checks.
- Run unit and integration tests.
- Build applications and packages.
- Validate deployment artifacts.
- Configure deployment from the main branch after successful checks.

**Acceptance criteria**

- Pull requests automatically run quality checks.
- Failed checks prevent merging according to repository policy.
- Main-branch deployments use validated builds.
- Build and deployment failures are visible.

#### D. Background job reliability

**Priority: P1 — High**

Current gap:

- Vercel execution runs due jobs inline.
- Delayed retries wait for subsequent requests.
- Webhook redelivery depends on the current process execution model.

Planned scope:

- Add a scheduled trigger or external worker mechanism.
- Ensure due jobs are processed independently of incoming user requests.
- Ensure delayed retries execute reliably.
- Improve webhook redelivery reliability.
- Preserve job lease and idempotency behavior.
- Evaluate a dedicated queue such as Redis and BullMQ when justified.

**Acceptance criteria**

- Delayed jobs execute without requiring a new user request.
- Failed jobs are retried according to policy.
- Worker crashes do not permanently lose claimed jobs.
- Duplicate processing is handled safely.
- Webhook retries continue independently of user traffic.

#### E. Organization-level usage quotas

**Priority: P2 — Medium**

Current gap:

- Per-minute rate limiting and usage metering exist.
- Monthly organization quotas are not implemented.

Planned scope:

- Define monthly request quotas.
- Track usage by organization.
- Support configurable quota limits.
- Return clear quota-exceeded responses.
- Provide usage information to organization administrators.

**Acceptance criteria**

- Usage is aggregated at organization level.
- Configured limits are enforced.
- Quota errors are documented and consistent.
- Existing per-minute rate limits continue to work.

#### F. Observability

**Priority: P2 — Medium**

Current gap:

- Structured JSON logging exists.
- Distributed traces and metrics are not implemented.

Planned scope:

- Integrate OpenTelemetry.
- Add request tracing.
- Add job and workflow execution tracing.
- Capture processing-stage duration.
- Track API errors and latency.
- Track AI provider usage and failures.
- Track webhook delivery outcomes.
- Ensure logs and traces avoid exposing secrets or unnecessary document content.

**Acceptance criteria**

- Requests can be traced across relevant processing stages.
- Background jobs and agent workflows expose operational status and timing.
- API, AI, document, and webhook failures are measurable.
- Sensitive values are excluded from telemetry.

#### G. Legacy document migration

**Priority: P2 — Medium**

Current gap:

- Documents uploaded before organization tenancy may have no `orgId`.
- These documents are currently visible only to the super admin.

Planned scope:

- Identify legacy documents.
- Define organization ownership or archival policy.
- Implement a controlled migration.
- Validate ownership after migration.
- Preserve document integrity and references.

**Acceptance criteria**

- Legacy documents are assigned to an authorized organization or remain under an explicit restricted-access policy.
- Migration results are verifiable.
- No document becomes visible to an unauthorized organization.

#### H. Scaling and service separation

**Priority: P3 — Future**

Current architecture:

- Modular monolith.
- API, worker, and webhook execution are hosted within the current application architecture.
- MongoDB stores records and original files through GridFS.

Planned direction when operational demand justifies it:

- Separate document workers.
- Separate webhook workers.
- Introduce dedicated queue infrastructure.
- Evaluate S3-compatible object storage for original files.
- Scale worker concurrency independently.
- Retain shared package contracts and service boundaries.

**Acceptance criteria**

- Service separation does not duplicate business logic.
- Existing APIs and SDK contracts remain compatible.
- Background workloads can scale independently.
- Tenant isolation and observability remain consistent.

---

## 5. Feature Map

| Capability | REST API | SDK | MCP | Web |
|---|---|---|---|---|
| Document processing | Documents and jobs | `documents.*`, `jobs.*` | Upload and document tools | Document workspace |
| Generative AI | `/ai/*` | `ai.*` | Classification, summary, Q&A | AI panel |
| Audit | `/audit/*` | `audit.*` | `run_audit` | Audit builder and findings |
| Agents | `/agents/*` | `agents.*` | Workflow and run tools | Agent panel |
| API keys and usage | `/developer/*` | `developer.*` | `whoami` | Developer console |
| Webhooks | `/webhooks/*` | `webhooks.*` | — | Developer console |
| Accounts | `/auth/*`, `/orgs/*` | — | — | Authentication and team |
| Governance | `/admin/*` | — | — | Platform administration |
| Hosted MCP | `/mcp` | — | 13 tools | MCP documentation |
| System | `/health`, `/openapi.json`, `/docs` | — | — | System status |

## 6. Technology Stack

The following reflects the current implementation, not an alternative proposed stack.

| Area | Technology |
|---|---|
| Architecture | Modular monolith, npm workspaces |
| Language | TypeScript 5 |
| Runtime | Node.js 20+ |
| API | Express 5 |
| Validation | Zod v4 |
| Web | React, Vite, Tailwind CSS 3 |
| Database | MongoDB |
| File storage | MongoDB GridFS |
| Job queue | MongoDB-backed queue with leases and retries |
| PDF processing | pdfjs-dist |
| DOCX processing | mammoth |
| Image processing | sharp |
| File detection | file-type |
| OCR | tesseract.js |
| PDF rendering | @napi-rs/canvas |
| AI | OpenAI Agents SDK behind `AiProvider` |
| MCP | MCP TypeScript SDK |
| Authentication | Hashed API keys, HS256 session JWTs |
| Webhooks | HMAC-SHA256 |
| API documentation | OpenAPI 3.0 and Swagger UI |
| Logging | Structured JSON logger |
| Testing | Vitest |
| Deployment | Vercel or Node.js host |
| Configuration | Application configuration and environment variables |

## 7. Repository Structure

```text
document-intelligence/
├── api/
│   └── index.ts
│
├── apps/
│   ├── api/
│   │   └── src/
│   │       ├── main.ts
│   │       ├── app.ts
│   │       ├── container.ts
│   │       ├── config/
│   │       ├── core/
│   │       ├── middleware/
│   │       ├── openapi/
│   │       └── modules/
│   │           ├── accounts/
│   │           ├── admin/
│   │           ├── documents/
│   │           ├── jobs/
│   │           ├── ai/
│   │           ├── audit/
│   │           ├── agents/
│   │           ├── developer/
│   │           ├── webhooks/
│   │           └── mcp/
│   │
│   ├── mcp-server/
│   └── web/
│
├── packages/
│   ├── shared-types/
│   ├── evidence-engine/
│   ├── document-engine/
│   ├── ai-engine/
│   ├── audit-engine/
│   ├── agent-engine/
│   ├── webhook-engine/
│   └── sdk/
│
├── docs/
│   ├── brd.md
│   ├── decisions.md
│   └── guide/
│
├── tests/
│   ├── unit/
│   ├── api/
│   ├── sdk/
│   ├── mcp/
│   └── engine/
│
├── vercel.json
└── package.json
```

**Architecture note:** The platform remains a modular monolith. Workers, MCP, and webhook processing should be separated into independently deployed services only when scale or operational requirements justify it.

## 8. Security and Platform Requirements

Security is a cross-cutting requirement across all milestones.

| Area | Requirement |
|---|---|
| Authentication | Session-based user authentication and API keys |
| Authorization | Role and scope-based access |
| Tenancy | Organization ownership enforced on every tenant resource |
| File storage | Private access to original documents |
| API keys | Hash storage, rotation, revocation |
| Sessions | Secure cookies and server-side revocation |
| CSRF | Trusted-origin checks for cookie-based state changes |
| Rate limits | Per-key, user, or IP request limits |
| Quotas | Organization-level usage limits (planned) |
| MCP | API scope enforcement for all tools |
| Webhooks | HMAC signatures, timestamp verification, SSRF protection |
| AI security | Prompt-injection protections and controlled tool access |
| Logging | No secrets or unnecessary document content |
| Evidence | Source traceability for extracted facts and findings |

## 9. Development Completion Strategy

A milestone is complete only when:

1. Its agreed scope is implemented.
2. Public interfaces and internal contracts are documented.
3. Unit and integration tests pass.
4. Error handling and structured logging are implemented.
5. Relevant security requirements are addressed.
6. The capability can be demonstrated independently through the web application or API.
7. Documentation and README reflect the implementation.
8. The implementation status in this BRD is updated.

## 10. Known Gaps and Development Roadmap

| Priority | Gap | Status | Planned direction |
|---|---|---|---|
| P0 | AI, audit, and agent organization isolation | Open | Add `orgId`, ownership checks, scoped queries, migration, and security tests |
| P1 | Production CORS policy | Open | Restrict origins to trusted web origins |
| P1 | CI/CD | Open | Automated lint, type-check, tests, builds, and deployment |
| P1 | Background job reliability | Open | Scheduled processing or external queue/worker |
| P2 | Organization quotas | Open | Monthly organization-level limits |
| P2 | Observability | Open | OpenTelemetry traces and metrics |
| P2 | Legacy document ownership | Open | Controlled migration or restricted-access policy |
| P3 | Scaling | Future | Separate workers, dedicated queue, object storage |

## 11. Milestone Dependency Order

| Order | Milestone | Dependency |
|---:|---|---|
| 1 | Document Core | Foundational setup |
| 2 | Document Intelligence API | Document Core |
| 3 | Generative AI Engine | Document Core |
| 4 | Configurable Audit Engine | Document Core + AI Engine |
| 5 | Agentic AI Engine | AI Engine + Audit Engine |
| 6 | Developer Platform | Stable platform services |
| 7 | Web Workspace, Accounts & Governance | Developer Platform + API |
| 8 | Tenant Isolation & Production Readiness | Existing platform + all tenant-aware modules |

Milestones 2 and 3 may overlap after the Document Core is stable.

## 12. Release Definition

### Current implemented release

The current product baseline supports:

1. User sign-up, organization creation, and team invitations.
2. PDF, DOCX, and image uploads.
3. Document processing, OCR, layout analysis, tables, and evidence generation.
4. AI classification, summarization, extraction, Q&A, analysis, and comparison.
5. Configurable audit creation and execution.
6. Evidence-linked audit findings and human review.
7. Agent workflows with parallel execution and approval checkpoints.
8. Scoped API keys and usage metering.
9. TypeScript SDK.
10. Signed webhooks.
11. Hosted and local MCP.
12. Web workspace and developer console.
13. Platform super admin and cross-organization governance.

### Next release

The next release focuses on:

1. Organization isolation for AI, audit, and agent data.
2. Ownership validation for all referenced documents and resources.
3. Cross-tenant security testing.
4. Production CORS restrictions.
5. CI/CD automation.
6. Reliable background processing and webhook redelivery.

### Subsequent improvements

- Organization-level quotas.
- OpenTelemetry observability.
- Legacy document migration.
- Independent worker deployment.
- Dedicated queue and object storage when justified by scale.

---

## 13. Immediate Development Focus

**Next priority: Tenant Isolation & Production Readiness — Milestone 8.**

The first implementation task should be organization isolation across AI, audit, and agent modules.

Recommended implementation sequence:

1. Audit all tenant-owned collections and repositories.
2. Define organization ownership contracts for AI, audit, and agent resources.
3. Add `orgId` to relevant models and persistence layers.
4. Enforce document ownership before every AI, audit, and agent operation.
5. Add organization filters to all read and write queries.
6. Review API, web, SDK, and MCP access paths.
7. Add cross-organization authorization tests.
8. Define and execute a legacy-data migration.
9. Verify that organization switching does not expose previously accessed resources.

**Release gate:** Do not onboard untrusted external organizations until the P0 tenant-isolation gap is closed and verified through automated tests.

---

**Development direction:** Continue with the existing modular monolith, preserve the implemented architecture, close the critical tenant-isolation gap, and progressively improve production reliability, governance, and observability. Split services only when justified by real operational requirements.
