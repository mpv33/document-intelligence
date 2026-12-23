# Business Requirements Document (BRD)
## Document Intelligence & Agentic Audit Platform

| Document attribute | Details |
|---|---|
| Document type | Development-Focused Business Requirements Document |
| Version | 3.1 |
| Status | Development baseline and implementation roadmap |
| Architecture | Modular monolith, API-first, TypeScript monorepo |
| Primary capability | Document Intelligence |
| AI capabilities | Generative AI and Agentic AI |
| Supported interfaces | Web application, REST API, TypeScript SDK, MCP, Webhooks |
| Domain | Industry-independent |
| Runtime | Node.js 20+ |

---

# 1. Project Overview

## 1.1 Project Objective

Build a domain-independent Document Intelligence & Agentic Audit Platform that processes documents, extracts structured information, performs AI-powered analysis, executes configurable audits, and orchestrates agentic workflows.

The platform exposes its capabilities through:

- A web-based document workspace.
- Versioned REST APIs.
- Scoped API key authentication.
- A TypeScript SDK.
- Model Context Protocol (MCP) tools.
- Event-driven webhooks.
- Multi-tenant organization accounts.
- Platform-level administration and governance.

The platform should provide reusable document intelligence capabilities without hardcoding industry-specific document types, business rules, or workflows.

Users and developers should be able to define their own document categories, extraction schemas, audit rules, and workflows through configuration.

## 1.2 Product Vision

Provide a reusable infrastructure layer that enables applications and organizations to understand, extract, analyze, validate, and audit information contained in documents.

Document processing is the foundation. Generative AI adds intelligence, configurable audit rules provide validation, and agentic workflows coordinate complex operations.

## 1.3 Core Capabilities

| Capability | Description |
|---|---|
| Document Intelligence | Upload, parse, OCR, normalize, and understand documents |
| Generative AI | Classification, extraction, summarization, Q&A, analysis, and comparison |
| Agentic AI | Multi-agent orchestration, tool execution, handoffs, parallel workflows, and human approval |
| Audit Engine | Configurable deterministic and AI-assisted document validation |
| REST API | Versioned APIs for platform capabilities |
| API Key Management | Application credentials, scopes, rotation, revocation, and usage tracking |
| TypeScript SDK | Developer-friendly typed integration |
| MCP Server | Expose platform capabilities to compatible AI clients |
| Webhooks | Signed event notifications and delivery tracking |
| Web Workspace | Document management, AI operations, audits, and agent workflows |
| Multi-Tenant Accounts | Organization-based access and resource isolation |
| Platform Governance | Platform administration, monitoring, and organization-level visibility |

---

# 2. Business Goals and Success Criteria

## 2.1 Business Goals

1. Provide a reusable document-processing and intelligence platform.
2. Support multiple document formats and scanned documents.
3. Enable configurable structured data extraction.
4. Provide evidence-grounded AI analysis.
5. Support configurable document audits without requiring code changes for every rule.
6. Enable multi-step agentic workflows using controlled tools.
7. Expose capabilities through developer-friendly integration interfaces.
8. Support multiple organizations with isolated resources.
9. Provide a web workspace for users and an integration platform for developers.
10. Establish a foundation that can scale into independently deployed services when justified by demand.

## 2.2 Success Criteria

The platform should allow an organization to:

- Upload and process supported documents.
- Retrieve normalized document data and evidence.
- Extract structured information using custom schemas.
- Ask questions about documents.
- Compare multiple documents.
- Configure and execute audit rules.
- Review findings and record human decisions.
- Execute agent workflows with checkpoints.
- Integrate using REST APIs, SDK, or MCP.
- Receive signed webhook events.
- Manage API keys and developer access.
- Collaborate through organization accounts.
- Access only authorized organization resources.

---

# 3. Scope

## 3.1 In Scope

### Document Intelligence
- Document upload and validation.
- File type detection.
- PDF and DOCX parsing.
- Image processing.
- OCR for scanned content.
- Layout and table detection.
- Document normalization.
- Evidence and provenance generation.
- File integrity verification.
- Asynchronous processing and retry.

### Generative AI
- Document classification.
- Configurable structured extraction.
- Document summarization.
- Document question answering.
- Document analysis.
- Multi-document comparison.
- AI execution metadata and version tracking.

### Configurable Audit Engine
- Configurable audit definitions.
- Versioned audit configurations.
- Deterministic rule evaluation.
- AI-assisted anomaly checks.
- Evidence-linked findings.
- Severity and review status.
- Human review and approval.

### Agentic AI
- Specialist agents.
- Tool registry.
- Agent orchestration.
- Sequential and parallel execution.
- Conditional workflow steps.
- Retry and cancellation.
- Human approval checkpoints.
- Persisted workflow execution traces.

### Developer Platform
- REST APIs.
- API key management.
- Scoped authorization.
- Usage metering and rate limiting.
- TypeScript SDK.
- MCP hosted and local interfaces.
- Webhook registration and delivery.
- OpenAPI documentation.

### Web Workspace and Governance
- User authentication.
- Organization management.
- Team invitations and membership.
- Document workspace.
- AI and audit interfaces.
- Agent workflow management.
- Developer console.
- Platform administration.

## 3.2 Out of Scope

The following are not part of the current development baseline:

- Hardcoded support for one specific industry.
- Hardcoded industry-specific audit policies.
- Automatic acceptance of AI-generated findings without configured review.
- Unrestricted agent access to databases or internal repositories.
- Exposing model hidden chain-of-thought.
- Automatically splitting every package into a separately deployed microservice.
- Replacing the current MongoDB implementation with an unplanned database migration.
- Replacing the current job queue or file storage without a justified architectural decision.

---

# 4. Development Principles

1. **Domain independence:** Document categories, schemas, rules, and workflows must be configurable.
2. **Document-first architecture:** Document processing must work independently of AI providers.
3. **Canonical document model:** AI, audit, and agent workflows consume a shared `NormalizedDocument` representation.
4. **Evidence-first intelligence:** Extracted values and findings should reference source evidence whenever available.
5. **Deterministic validation:** Exact calculations and predictable business validations must use deterministic services.
6. **AI separation:** AI-generated analysis must be distinguishable from deterministic validation results.
7. **Controlled agent execution:** Agents may invoke approved platform tools, not access databases or repositories directly.
8. **Human oversight:** Configured high-impact findings and workflow steps must support human review.
9. **Provider abstraction:** External AI, parser, storage, and infrastructure providers must sit behind interfaces.
10. **API consistency:** REST, SDK, MCP, and web interfaces must use shared application services.
11. **Asynchronous processing:** Long-running operations must support job execution, retry, and status tracking.
12. **Version traceability:** Record relevant model, prompt, schema, agent, rule, and processing pipeline versions.
13. **Security by design:** Enforce organization isolation, least privilege, secure credential handling, and controlled integrations.
14. **Modular monolith first:** Keep deployment and operational complexity manageable; extract services only when justified.

---

# 5. Functional Requirements

## 5.1 Document Core

| ID | Requirement | Priority |
|---|---|---|
| DOC-01 | Accept supported document uploads | Must |
| DOC-02 | Validate file size, content, and file type | Must |
| DOC-03 | Detect MIME type from file content | Must |
| DOC-04 | Parse PDF documents | Must |
| DOC-05 | Parse DOCX documents | Must |
| DOC-06 | Process supported image formats | Must |
| DOC-07 | Detect scanned PDF pages | Must |
| DOC-08 | Perform OCR when required | Must |
| DOC-09 | Extract document text and metadata | Must |
| DOC-10 | Detect document layout and tables | Should |
| DOC-11 | Normalize output into a canonical document model | Must |
| DOC-12 | Generate evidence references for extracted content | Must |
| DOC-13 | Track processing stage status and duration | Must |
| DOC-14 | Preserve partial results when an individual stage fails | Must |
| DOC-15 | Calculate SHA-256 document checksums | Must |
| DOC-16 | Support document integrity verification | Must |

## 5.2 Document Intelligence API

| ID | Requirement | Priority |
|---|---|---|
| API-01 | Provide versioned REST endpoints under `/api/v1` | Must |
| API-02 | Upload documents through multipart requests | Must |
| API-03 | List and retrieve documents | Must |
| API-04 | Retrieve normalized document results | Must |
| API-05 | Download original documents | Must |
| API-06 | Verify document integrity | Must |
| API-07 | Reprocess documents | Must |
| API-08 | Delete documents | Must |
| API-09 | Provide asynchronous processing jobs | Must |
| API-10 | Retrieve job status and errors | Must |
| API-11 | Support safe job retry and recovery | Must |
| API-12 | Provide OpenAPI documentation | Must |
| API-13 | Return a consistent response and error envelope | Must |

## 5.3 Generative AI Engine

| ID | Requirement | Priority |
|---|---|---|
| AI-01 | Support document classification | Must |
| AI-02 | Support configurable structured extraction | Must |
| AI-03 | Support document summarization | Must |
| AI-04 | Support document question answering | Must |
| AI-05 | Support document analysis | Must |
| AI-06 | Support multi-document comparison | Must |
| AI-07 | Validate AI output against defined schemas | Must |
| AI-08 | Reference valid evidence IDs in supported outputs | Must |
| AI-09 | Support configurable AI providers and models | Must |
| AI-10 | Maintain versioned prompts | Must |
| AI-11 | Record AI execution metadata | Must |
| AI-12 | Handle provider errors and invalid output safely | Must |

## 5.4 Configurable Audit Engine

| ID | Requirement | Priority |
|---|---|---|
| AUD-01 | Create and manage audit configurations | Must |
| AUD-02 | Validate audit configurations using schemas | Must |
| AUD-03 | Maintain audit configuration versions | Must |
| AUD-04 | Support required-field validation | Must |
| AUD-05 | Support completeness validation | Must |
| AUD-06 | Support cross-field validation | Must |
| AUD-07 | Support numeric range validation | Must |
| AUD-08 | Support date range validation | Must |
| AUD-09 | Support text pattern validation | Must |
| AUD-10 | Support field format validation | Must |
| AUD-11 | Support AI-assisted anomaly checks | Should |
| AUD-12 | Generate evidence-linked findings | Must |
| AUD-13 | Support severity and review status | Must |
| AUD-14 | Support human review of findings | Must |
| AUD-15 | Preserve rule and configuration snapshots for each run | Must |

## 5.5 Agentic AI Engine

| ID | Requirement | Priority |
|---|---|---|
| AG-01 | Provide specialist agents for document operations | Must |
| AG-02 | Provide a controlled tool registry | Must |
| AG-03 | Support sequential workflow execution | Must |
| AG-04 | Support parallel workflow execution | Must |
| AG-05 | Support conditional workflow execution | Must |
| AG-06 | Support step-level retry policies | Must |
| AG-07 | Support workflow cancellation | Must |
| AG-08 | Support human approval checkpoints | Must |
| AG-09 | Support workflow pause and resume | Must |
| AG-10 | Persist workflow runs and step results | Must |
| AG-11 | Track tool calls, errors, timing, and versions | Must |
| AG-12 | Prevent direct agent access to databases and repositories | Must |

## 5.6 Developer Platform

| ID | Requirement | Priority |
|---|---|---|
| DEV-01 | Create API keys | Must |
| DEV-02 | List API keys | Must |
| DEV-03 | Revoke API keys | Must |
| DEV-04 | Rotate API keys | Must |
| DEV-05 | Support read, write, and admin scopes | Must |
| DEV-06 | Enforce organization-bound credentials | Must |
| DEV-07 | Apply rate limits | Must |
| DEV-08 | Record API usage | Must |
| DEV-09 | Provide a typed TypeScript SDK | Must |
| DEV-10 | Provide hosted MCP access | Must |
| DEV-11 | Provide a local MCP server | Must |
| DEV-12 | Enforce MCP tool permissions | Must |
| DEV-13 | Support webhook endpoint registration | Must |
| DEV-14 | Sign webhook events | Must |
| DEV-15 | Retry failed webhook deliveries | Must |
| DEV-16 | Provide webhook delivery logs | Must |
| DEV-17 | Publish developer documentation | Must |

## 5.7 Accounts and Governance

| ID | Requirement | Priority |
|---|---|---|
| ORG-01 | Support user registration and authentication | Must |
| ORG-02 | Support organization creation | Must |
| ORG-03 | Support organization membership | Must |
| ORG-04 | Support organization invitations | Must |
| ORG-05 | Support organization switching | Must |
| ORG-06 | Support organization roles | Must |
| ORG-07 | Isolate documents by organization | Must |
| ORG-08 | Isolate API keys and webhooks by organization | Must |
| ORG-09 | Isolate AI, audit, and agent records by organization | Must |
| ORG-10 | Provide secure session management | Must |
| ORG-11 | Provide platform super-admin access | Must |
| ORG-12 | Provide platform-level usage overview | Should |
| ORG-13 | Record user and resource activity | Should |

---

# 6. System Architecture

## 6.1 Architectural Style

The current implementation uses a **modular monolith with npm workspaces**.

The system has separate application entry points and reusable backend packages. These packages have clear responsibility boundaries but share the same deployment and runtime where appropriate.

The architecture should not introduce independent services merely because a capability has its own package.

### Architecture layers

| Layer | Responsibility |
|---|---|
| Presentation | Web UI, REST controllers, MCP interfaces |
| Application | Use cases, orchestration, application services |
| Domain | Business entities, rules, domain contracts |
| Infrastructure | MongoDB, GridFS, job queue, AI provider, logging |
| Integration | Parsers, OCR, MCP, webhooks, external providers |
| Shared contracts | Types, schemas, and API contracts used across boundaries |

## 6.2 High-Level Architecture

```text
                         Consumers
        ┌──────────────────────────────────────────┐
        │                                          │
   Web Workspace     External Apps       AI Clients
        │                 │                  │
        ▼                 ▼                  ▼
   React Web UI       REST API          MCP Clients
        │                 │                  │
        └─────────────────┼──────────────────┘
                          ▼
                 Backend Application
                 ┌────────────────────┐
                 │ Authentication     │
                 │ Authorization      │
                 │ API Routes         │
                 │ Application Layer  │
                 └─────────┬──────────┘
                           │
                           ▼
                 Backend Business Modules
       ┌──────────────────────────────────────────┐
       │ Accounts       Documents                 │
       │ Processing     Generative AI             │
       │ Audit          Agentic AI                │
       │ Developer      Webhooks                  │
       │ Administration                           │
       └──────────────────┬───────────────────────┘
                          │
                          ▼
                  Platform Infrastructure
       ┌──────────────────────────────────────────┐
       │ MongoDB                                  │
       │ GridFS                                   │
       │ Job Queue                                │
       │ AI Provider Adapter                      │
       │ Parser and OCR Adapters                  │
       │ Event and Logging Infrastructure         │
       └──────────────────────────────────────────┘
                          │
                          ▼
                  External Integrations
       ┌──────────────────────────────────────────┐
       │ OpenAI Agents SDK                        │
       │ Document Parsing Libraries               │
       │ OCR Engine                               │
       │ Webhook Consumers                        │
       └──────────────────────────────────────────┘
```

## 6.3 Application Responsibilities

- `apps/backend`: API application, bootstrap, routing, middleware, dependency composition, and server entry point.
- `apps/worker`: optional separate runtime entry point for background jobs when operationally required.
- `apps/mcp-server`: local MCP stdio runtime.
- `apps/web`: React web workspace and developer portal.

The API application composes backend modules and infrastructure adapters. It should not become the location for all business logic.

## 6.4 Dependency Rules

1. Application use cases depend on domain contracts and abstractions.
2. Domain modules must not depend on Express, MongoDB, or provider-specific implementations.
3. Infrastructure adapters implement interfaces required by application or domain layers.
4. Controllers translate transport requests into application calls.
5. Shared packages contain reusable contracts, not duplicated business logic.
6. Agents call registered tools rather than accessing persistence directly.
7. The SDK communicates through public APIs rather than importing backend implementation packages.
8. MCP tools use the same authorization and application services as REST requests.

---

# 7. Repository Structure

## 7.1 Target Repository Structure

The following is the recommended backend-first target structure for the repository. It is a proposed organizational structure for refactoring; it must not be interpreted as confirmation that the existing source code has already been moved.

```text
document-intelligence/
│
├── apps/
│   ├── backend/
│   │   └── src/
│   │       ├── bootstrap/
│   │       ├── config/
│   │       ├── middleware/
│   │       ├── routes/
│   │       ├── container/
│   │       └── server.ts
│   │
│   ├── worker/
│   │   └── src/
│   │       └── main.ts
│   │
│   ├── mcp-server/
│   │   └── src/
│   │       └── index.ts
│   │
│   └── web/
│       └── src/
│
├── packages/
│   │
│   ├── backend/
│   │   │
│   │   ├── modules/
│   │   │   ├── accounts/
│   │   │   ├── documents/
│   │   │   ├── processing/
│   │   │   ├── ai/
│   │   │   ├── audit/
│   │   │   ├── agents/
│   │   │   ├── developer/
│   │   │   ├── webhooks/
│   │   │   └── administration/
│   │   │
│   │   ├── platform/
│   │   │   ├── database/
│   │   │   ├── storage/
│   │   │   ├── queue/
│   │   │   ├── security/
│   │   │   ├── logging/
│   │   │   ├── events/
│   │   │   ├── configuration/
│   │   │   └── observability/
│   │   │
│   │   └── integrations/
│   │       ├── document-parsers/
│   │       ├── ocr/
│   │       ├── ai-providers/
│   │       └── mcp/
│   │
│   ├── shared/
│   │   ├── types/
│   │   ├── schemas/
│   │   ├── contracts/
│   │   └── utilities/
│   │
│   └── sdk/
│       └── typescript/
│
├── docs/
│   ├── architecture/
│   ├── api/
│   ├── development/
│   └── decisions/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── e2e/
│   └── security/
│
├── infrastructure/
│   ├── deployment/
│   └── scripts/
│
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── README.md
```

## 7.2 Backend Module Internal Structure

Backend business modules should follow a consistent feature-oriented structure, using domain-driven design and clean architecture principles where appropriate.

Example:

```text
documents/
│
├── domain/
│   ├── entities/
│   ├── value-objects/
│   ├── repositories/
│   └── services/
│
├── application/
│   ├── use-cases/
│   ├── services/
│   ├── dto/
│   └── interfaces/
│
├── infrastructure/
│   ├── persistence/
│   └── adapters/
│
├── presentation/
│   ├── controllers/
│   └── routes/
│
└── index.ts
```

A module should only contain the layers it needs. Avoid adding empty folders or unnecessary abstractions simply to make every module look identical.

## 7.3 Package Ownership

| Location | Responsibility |
|---|---|
| `apps/backend` | API composition root and deployable HTTP application |
| `apps/worker` | Background processing runtime |
| `apps/mcp-server` | Local MCP runtime |
| `apps/web` | Frontend application |
| `packages/backend/modules` | Backend business capabilities |
| `packages/backend/platform` | Cross-cutting backend infrastructure |
| `packages/backend/integrations` | External provider and protocol adapters |
| `packages/shared` | Cross-boundary contracts and reusable utilities |
| `packages/sdk/typescript` | Public TypeScript SDK |
| `docs` | Technical documentation and architecture decisions |
| `tests` | Cross-package test suites |
| `infrastructure` | Deployment and operational configuration |

## 7.4 Module Ownership Guidelines

- Documents own document lifecycle and document-level application use cases.
- Processing owns orchestration of parsing, OCR, layout, and normalization.
- AI owns intelligence operations, prompts, schemas, and execution metadata.
- Audit owns audit configurations, rule evaluation, runs, findings, and review.
- Agents own agent definitions, workflow execution, and approval checkpoints.
- Developer owns API keys, scopes, and usage metering.
- Webhooks own endpoint registration, signing, delivery, and retry policies.
- Accounts own users, organizations, memberships, invitations, and sessions.
- Administration owns platform-level administrative capabilities.

Generic MongoDB connections, storage implementations, queue infrastructure, logging, and configuration belong to the backend platform layer. A module may define its own persistence interfaces and domain-specific repository contracts without owning a duplicate generic database implementation.

---

# 8. Development Milestones and Implementation Status

## 8.1 Milestone Overview

| # | Milestone | Status |
|---:|---|---|
| 1 | Document Core | Implemented |
| 2 | Document Intelligence API | Implemented |
| 3 | Generative AI Engine | Implemented |
| 4 | Configurable Audit Engine | Implemented |
| 5 | Agentic AI Engine | Implemented |
| 6 | Developer Platform | Implemented; quotas and CI/CD remain open |
| 7 | Web Workspace, Multi-Tenant Accounts & Governance | Implemented; AI/audit/agent tenancy remains open |
| 8 | Tenant Isolation & Production Readiness | Planned |

## 8.2 Milestone 1 — Document Core

**Objective:** Build a reusable engine that transforms uploaded files into normalized, evidence-linked documents.

### Implemented scope

1. File ingestion with configurable size limit (5 MB default).
2. Empty-file rejection.
3. MIME detection using `file-type`, with extension fallback.
4. Parser abstraction through `DocumentParser`.
5. PDF parsing using `pdfjs-dist`.
6. DOCX parsing using `mammoth`.
7. Image processing for PNG, JPEG, WebP, TIFF, and GIF using `sharp`.
8. Scanned-page detection using embedded character count (fewer than 24 characters indicates a scanned page).
9. OCR using `tesseract.js`.
10. PDF page rendering using `@napi-rs/canvas`.
11. Layout analysis for headings, lists, paragraphs, and tables.
12. Evidence references in the format `ev_<uuid>`.
13. Page and bounding-box evidence locations.
14. Normalization into `NormalizedDocument`.
15. Processing statuses: `completed`, `partial`, and `failed`.
16. Per-stage status, duration, and error metadata.
17. SHA-256 checksum generation.

### Main implementation packages in the current codebase

- `packages/document-engine`
- `packages/evidence-engine`
- `packages/shared-types`

### Acceptance criteria

- Supported files are processed without crashing on invalid inputs.
- Scanned content triggers OCR.
- Output follows the normalized document contract.
- Evidence references preserve available source locations.
- Partial results remain available when an individual processing stage fails.

**Status:** Implemented.

## 8.3 Milestone 2 — Document Intelligence API

**Objective:** Expose document processing through a versioned REST API.

### Implemented scope

1. Express 5 API under `/api/v1`.
2. Consistent response envelope: `{ success, data | error }`.
3. Zod validation.
4. Document upload, list, get, result, file download, verification, reprocess, and delete.
5. Organization-scoped checksum deduplication.
6. MongoDB GridFS storage through `FileStorage`.
7. MongoDB-backed job queue.
8. Job leases and recovery.
9. Exponential retry backoff.
10. Job listing, status, and manual retry.
11. Conflict protection for already queued or running jobs.
12. OpenAPI 3.0 specification.
13. Swagger UI at `/docs`.
14. Local runtime with job polling.
15. Vercel serverless runtime that processes due jobs inline.

### Current implementation details

- `apps/api/src/modules/documents`
- `apps/api/src/modules/jobs`
- `apps/api/src/openapi`
- `apps/api/src/core`

### Acceptance criteria

- Documents can be uploaded and processed asynchronously.
- Processing status and results can be retrieved.
- Failed jobs can be retried safely.
- API responses and errors follow a consistent format.

**Status:** Implemented.

## 8.4 Milestone 3 — Generative AI Engine

**Objective:** Provide configurable, evidence-grounded AI capabilities using normalized documents.

### Implemented scope

1. `AiProvider` abstraction.
2. OpenAI Agents SDK provider.
3. Deterministic mock provider when `OPENAI_API_KEY` is unavailable.
4. Configurable model selection.
5. Default model: `gpt-4o-mini`.
6. Provider error and schema-validation retries.
7. Document classification.
8. User-defined structured extraction.
9. Document summarization.
10. Document question answering.
11. Document analysis.
12. Multi-document comparison.
13. Zod v4 output schemas.
14. Evidence-ID filtering.
15. Versioned prompt registry (`PROMPT_REGISTRY`).
16. AI execution records containing model, prompt version, timing, and usage metadata.

### Main implementation locations

- `packages/ai-engine`
- `apps/api/src/modules/ai`

### Acceptance criteria

- AI consumes normalized documents rather than raw uploaded files.
- Structured extraction follows user-defined schemas.
- AI outputs are validated before being accepted.
- Supported factual outputs reference valid evidence.
- Model and prompt versions are recorded.
- Provider failures are handled safely.

**Status:** Implemented.

## 8.5 Milestone 4 — Configurable Audit Engine

**Objective:** Provide a configurable audit system combining deterministic validation and AI-assisted checks.

### Implemented scope

1. Zod-validated audit configurations.
2. Audit configuration version history.
3. Optimistic concurrency through `expectedVersion`.
4. Rule types:
   - `required_field`
   - `completeness`
   - `cross_field`
   - `numeric_range`
   - `date_range`
   - `text_pattern`
   - `field_format`
   - `ai_anomaly`
5. Built-in document quality, invoice, and contract templates.
6. Configurable rule evaluation through `evaluateAudit()`.
7. Deterministic checks without I/O or AI calls.
8. AI-assisted rules that can be skipped using `skipAi`.
9. Evidence-linked findings.
10. Severity, explanation, and review status.
11. Per-rule outcomes:
    - `passed`
    - `failed`
    - `skipped`
    - `error`
12. Aggregate outcomes:
    - `passed`
    - `passed_with_findings`
    - `incomplete`
    - `failed`
13. Human review of individual findings.
14. Audit runs preserving the configuration and rule versions used.

### Main implementation locations

- `packages/audit-engine`
- `apps/api/src/modules/audit`

### Acceptance criteria

- Audit rules can be configured without changing application code.
- Deterministic checks are reproducible.
- AI-assisted findings are distinguishable from deterministic results.
- Findings include evidence and review metadata.
- Every run preserves the configuration version used.

**Status:** Implemented.

## 8.6 Milestone 5 — Agentic AI Engine

**Objective:** Coordinate document intelligence, AI operations, and audit workflows through controlled agent tools.

### Implemented scope

1. Specialist agents for:
   - Document understanding.
   - Classification.
   - Extraction.
   - Completeness.
   - Consistency.
   - Anomaly detection.
   - Audit findings.
2. Controlled `ToolRegistry`.
3. `AgentWorkflowRunner`.
4. Sequential execution.
5. Parallel execution.
6. Conditional execution.
7. Per-step retry.
8. Workflow cancellation.
9. Human approval checkpoints.
10. Pause and resume.
11. Persisted workflow runs.
12. Step statuses, tool calls, results, errors, timing, and version metadata.
13. Workflow APIs for listing, starting, retrieving, approving, rejecting, and cancelling runs.

### Built-in workflows

- `full-document-audit`
- `quick-triage`
- `human-reviewed-extraction`

### Main implementation locations

- `packages/agent-engine`
- `apps/api/src/modules/agents`

### Agent execution constraints

- Agents use registered tools only.
- Agents do not access databases or repositories directly.
- Application services perform authorized operations.
- Execution traces record operational information.
- Hidden model chain-of-thought is not stored or exposed.

### Acceptance criteria

- Agents invoke approved tools.
- Sequential, parallel, and conditional execution work.
- Failed steps retry according to policy.
- Human approval pauses and resumes workflows.
- Operational traces capture tool calls, results, errors, and timing.

**Status:** Implemented.

## 8.7 Milestone 6 — Developer Platform

**Objective:** Make platform capabilities accessible to external developers and AI clients.

### A. API key management

Implemented capabilities:

- API key creation.
- API key listing.
- API key revocation.
- API key rotation.
- Hashed key storage.
- Organization-bound keys.
- Permission scopes:
  - `read`
  - `write`
  - `admin`
- Admin scope implies read and write permissions.
- Rate limiting of 120 requests per minute per API key, user, or client IP.
- `Retry-After` response on rate-limit errors.
- Per-key daily usage metering for reads, writes, and errors.

### B. TypeScript SDK

Package:

`document-intelligence-sdk`

Implemented capabilities:

- Typed client for documents, jobs, AI, audit, agents, webhooks, and developer keys.
- `DocumentIntelligenceError`.
- Automatic retries.
- `waitForDocument` helper.
- `waitForRun` helper.
- Webhook signature verification helper.

### C. MCP integration

Hosted MCP:

- Endpoint: `/api/v1/mcp`.
- Streamable HTTP transport.
- Stateless request handling.
- API key authentication through Bearer authorization or `X-API-Key`.

Local MCP:

- Stdio runtime under `apps/mcp-server`.
- Uses the TypeScript SDK.

Implemented tools:

**Read tools**
1. `whoami`
2. `list_documents`
3. `get_document`
4. `get_document_result`
5. `list_agent_workflows`
6. `get_agent_run`

**Write tools**
1. `upload_document`
2. `classify_document`
3. `summarize_document`
4. `ask_document`
5. `run_audit`
6. `start_agent_workflow`
7. `approve_agent_run`

MCP access rules:

- API key scopes determine accessible tools.
- Read-only keys cannot access write tools.
- Hosted `readOnly=true` and local `DI_MCP_READ_ONLY=true` can restrict access further.
- Client flags cannot grant permissions that the API key does not have.
- MCP calls follow normal API authorization, tenancy, rate limiting, and metering.

### D. Webhooks

Implemented events:

- `document.processed`
- `document.failed`
- `audit.completed`
- `agent.run.waiting_approval`
- `agent.run.completed`
- `agent.run.failed`
- `webhook.test`

Implemented capabilities:

- Endpoint registration.
- Per-endpoint signing secret.
- HMAC-SHA256 signatures.
- Timestamped `DI-Signature` header.
- SDK verification helper.
- Exponential retry.
- Five delivery attempts.
- Two-second base retry interval.
- Ten-second request timeout.
- Delivery logs.
- SSRF protection against private and loopback targets unless explicitly allowed.

### E. Developer experience

Implemented web routes and pages:

- `/developers`
- `/docs`
- `/developer`

Capabilities include:

- Developer landing page.
- Authentication documentation.
- REST API documentation.
- SDK examples.
- Webhook documentation.
- MCP documentation.
- API key management.
- Usage console.
- Webhook management and delivery logs.
- Team management.
- Swagger UI and OpenAPI JSON.

### Acceptance criteria

- External applications authenticate using scoped API keys.
- Keys can be revoked and rotated.
- SDK and MCP use shared platform services.
- Webhooks are signed and retried.
- Usage is tracked per API key.
- MCP read-only permissions cannot be bypassed by client configuration.

**Status:** Implemented. Monthly organization quotas and CI/CD remain open.

## 8.8 Milestone 7 — Web Workspace, Multi-Tenant Accounts & Platform Governance

**Objective:** Provide a user-facing workspace, organization accounts, developer access, and platform administration.

### A. Accounts and organizations

Implemented capabilities:

- Sign-up.
- Sign-in.
- Sign-out.
- Current session retrieval.
- Organization creation.
- Organization membership.
- `org_admin` and `developer` roles.
- Member invitations.
- Member removal.
- Organization switching.
- Organization-scoped documents, API keys, and webhooks.
- Document uploader tracking through `uploadedBy`.
- Authentication rate limiting.

### B. Session security

| Rule | Implemented behavior |
|---|---|
| Cookie security | HttpOnly, SameSite Strict, Path `/`, Secure in production |
| User session lifetime | Seven days |
| Super-admin session lifetime | Twelve hours |
| Token identity | Unique `jti` |
| Logout | Server-side token revocation |
| Organization switching | Previous token revoked |
| Revocation storage | `revoked_sessions` with MongoDB TTL |
| CSRF | Origin validation for cookie-based state-changing requests and authentication operations |
| Non-browser authentication | API keys rather than browser session cookies |

### C. Platform administration

Implemented capabilities:

- `PLATFORM_SUPER_ADMIN_KEY` configuration.
- Operator sign-in.
- Super-admin session.
- `X-Admin-Token` support for scripts.
- Cross-organization document visibility.
- Organization filtering.
- Platform overview endpoint: `GET /admin/overview`.

Platform overview includes:

- Organization totals.
- User totals.
- Document totals.
- Storage usage.
- API key totals.
- Webhook totals.
- Request totals.
- Per-organization membership and usage.
- Per-user organization and upload information.
- Recent platform uploads.

### D. Web application

Technology: React, Vite, and Tailwind CSS.

Implemented interfaces:

- Public landing page.
- Sign-in and sign-up.
- Operator sign-in.
- Document workspace.
- File upload and processing status.
- Document viewer for text, tables, layout, and evidence.
- Original document download.
- Integrity verification.
- AI operations panel.
- Audit builder and runner.
- Finding review.
- Agent workflow execution.
- Agent approval interface.
- Developer console.
- API key and usage management.
- Webhook management.
- Team management.
- Platform administration.

### Acceptance criteria

- Users can create or join organizations.
- Organization members can manage access according to their roles.
- Documents, API keys, and webhooks are organization-scoped.
- Duplicate files uploaded by different organizations remain separate.
- Super admins can view platform-wide resources.
- Regular users cannot access administrative endpoints.
- Logout revokes the previous session.
- Cross-site cookie-based writes and authentication requests are rejected.
- AI, audit, and agent tenancy isolation is still open and belongs to Milestone 8.

**Status:** Implemented with tenancy gaps documented below.

## 8.9 Milestone 8 — Tenant Isolation & Production Readiness

**Objective:** Close remaining organization-isolation gaps, improve production reliability, and establish operational readiness.

### P0 — Tenant isolation

1. Add `orgId` to AI execution records.
2. Add `orgId` to audit configurations and runs.
3. Add `orgId` to agent runs.
4. Validate document ownership before every AI operation.
5. Validate document ownership before every audit operation.
6. Validate document ownership before every agent operation.
7. Apply organization filters to all list and retrieval operations.
8. Apply organization checks to updates and review actions.
9. Validate evidence references against the owning organization.
10. Ensure REST, SDK, MCP, and web interfaces use the same authorization rules.
11. Add automated cross-organization access tests.
12. Define a migration or restricted-access policy for legacy records.

**Release requirement:** Do not onboard untrusted external organizations until these isolation controls are implemented and automated tests pass.

### P1 — Production configuration and automation

**CORS**
- Replace the current wildcard production CORS configuration with trusted origins.
- Keep development configuration separate.
- Test credentialed requests and origin validation.

**CI/CD**
- Add automated linting.
- Add TypeScript type checking.
- Run unit and integration tests.
- Run build verification.
- Deploy from the approved branch after checks pass.

**Background job reliability**
- Improve scheduled job execution for serverless deployments.
- Ensure delayed retries do not depend solely on a later incoming request.
- Support a scheduled trigger or external worker.
- Improve recovery and idempotency.
- Improve webhook retry reliability.

### P2 — Operational capabilities

**Monthly quotas**
- Introduce organization-level monthly usage quotas.
- Provide clear quota-exceeded responses.
- Keep per-minute rate limits.
- Expose usage and quota information through the developer console.

**Observability**
- Add OpenTelemetry tracing and metrics.
- Track request and job latency.
- Track AI provider usage and failures.
- Track workflow and webhook execution.
- Preserve structured logs.

**Legacy document policy**
- Decide whether to migrate legacy documents to organizations or maintain restricted administrative access.

### P3 — Future scaling

- Extract background workers when operational load justifies it.
- Separate webhook delivery workers if needed.
- Consider S3-compatible object storage for originals.
- Consider a dedicated queue such as Redis and BullMQ.
- Introduce independent service deployment only where scaling, reliability, or ownership requires it.

**Status:** Planned.

---

# 9. Feature and API Mapping

| Capability | REST API | SDK | MCP | Web interface |
|---|---|---|---|---|
| Documents | `/documents` | `documents.*` | Upload, list, get, result | Document workspace |
| Jobs | `/jobs` | `jobs.*` | — | Processing status |
| Generative AI | `/ai` | `ai.*` | Classify, summarize, ask | AI panel |
| Audit | `/audit` | `audit.*` | Run audit | Audit builder and findings |
| Agents | `/agents` | `agents.*` | Workflow tools | Agent workflow panel |
| API keys | `/developer/keys` | `developer.*` | `whoami` | Developer console |
| Usage | `/developer/usage` | `developer.*` | — | Usage console |
| Webhooks | `/webhooks` | `webhooks.*` | — | Webhook console |
| Accounts | `/auth`, `/orgs` | — | — | Authentication and team |
| Administration | `/admin` | — | — | Platform tab |
| MCP | `/mcp` | — | All supported tools | MCP documentation |
| System | `/health`, `/openapi.json`, `/docs` | — | — | System status and docs |

## 9.1 API conventions

- Base path: `/api/v1`.
- JSON request and response bodies except file upload/download.
- Consistent success and error envelope.
- Schema validation at API boundaries.
- Explicit authorization checks.
- Stable resource identifiers.
- Appropriate HTTP status codes.
- OpenAPI documentation for public endpoints.

---

# 10. Technology Stack

The following represents the technology stack recorded for the current implementation. It is not a proposal to replace the existing implementation.

| Area | Technology |
|---|---|
| Architecture | Modular monolith, npm workspaces |
| Language | TypeScript 5 |
| Runtime | Node.js 20+ |
| Backend framework | Express 5 |
| Validation | Zod v4 |
| Frontend | React |
| Frontend tooling | Vite |
| Styling | Tailwind CSS 3 |
| Database | MongoDB |
| File storage | MongoDB GridFS |
| Background jobs | MongoDB-backed job queue with leases and retries |
| PDF processing | `pdfjs-dist` |
| DOCX processing | `mammoth` |
| Image processing | `sharp` |
| MIME detection | `file-type` |
| OCR | `tesseract.js` |
| PDF rendering | `@napi-rs/canvas` |
| AI integration | OpenAI Agents SDK |
| AI abstraction | `AiProvider` |
| MCP | MCP TypeScript SDK |
| API authentication | Hashed API keys |
| Session authentication | HS256 JWT |
| Webhook signing | HMAC-SHA256 |
| API documentation | OpenAPI 3.0 and Swagger UI |
| Logging | Structured JSON logger |
| Testing | Vitest |
| Deployment | Vercel or Node.js host |

## 10.1 Configuration

Current configuration and secrets include:

- `MONGO_URI`
- `PLATFORM_SUPER_ADMIN_KEY`
- `OPENAI_API_KEY` (optional for deterministic mock provider operation)

Non-secret settings are maintained in the application configuration.

Secrets must be supplied through environment configuration and must not be committed to source control.

---

# 11. Data Architecture

## 11.1 Core Data Entities

| Entity | Purpose |
|---|---|
| User | Platform user identity |
| Organization | Tenant boundary |
| Membership | User-to-organization relationship and role |
| Invitation | Organization invitation |
| Session | Authenticated session |
| RevokedSession | Revoked session token tracking |
| Document | Uploaded document metadata and processing status |
| NormalizedDocument | Canonical parsed document representation |
| Evidence | Source references for extracted content |
| Job | Background processing job |
| AiExecution | AI operation metadata |
| AuditConfig | Configurable audit definition |
| AuditConfigVersion | Historical audit configuration |
| AuditRun | Audit execution and findings |
| AgentWorkflow | Workflow definition |
| AgentRun | Workflow execution |
| ApiKey | Hashed developer credentials |
| ApiUsage | API usage records |
| WebhookEndpoint | Registered event destination |
| WebhookDelivery | Delivery attempt and status |

## 11.2 Organization Ownership

Organization-owned resources must include an organization identifier and be queried through an authorized organization context.

The ownership model applies to:

- Documents.
- Jobs.
- AI executions.
- Audit configurations and runs.
- Agent workflows and runs.
- API keys.
- Webhook endpoints and deliveries.
- Usage records.

Platform super-admin access is a separately authorized administrative capability and must not weaken regular tenant authorization.

## 11.3 Evidence Model

Evidence references should preserve available provenance, including:

- Evidence ID.
- Document ID.
- Page number.
- Source text.
- Bounding box or coordinates when available.
- Source element or block type.
- Extraction method.
- Confidence where available.

Evidence is a reference to source material, not a guarantee that an AI interpretation is factually correct.

## 11.4 Versioning and Traceability

Where applicable, execution records should preserve:

- Document processing pipeline version.
- Parser and OCR implementation version.
- Extraction schema version.
- Prompt version.
- Model identifier.
- Audit configuration and rule version.
- Agent and workflow version.
- Execution timestamps and status.

---

# 12. Security Requirements

## 12.1 Authentication

- Support secure user sessions.
- Store API keys as hashes.
- Support API key rotation and revocation.
- Use short-lived administrative sessions.
- Keep session secrets outside source control.

## 12.2 Authorization

- Enforce organization ownership at the service and persistence boundaries.
- Apply API key scopes consistently.
- Restrict administrative endpoints.
- Validate ownership before document, AI, audit, and agent operations.
- Apply least-privilege access to tools and integrations.

## 12.3 File Security

- Validate actual file content.
- Reject empty and unsupported files.
- Enforce upload size limits.
- Avoid trusting client-supplied MIME types.
- Keep original files behind authorized storage operations.
- Verify integrity using checksums.

## 12.4 AI and Agent Security

- Treat document contents as untrusted input.
- Protect against prompt injection in documents.
- Do not allow document text to grant new tool permissions.
- Restrict agents to registered tools.
- Validate tool inputs and outputs.
- Keep deterministic validation separate from model reasoning.
- Do not expose hidden chain-of-thought.
- Record operational execution traces without storing hidden reasoning.

## 12.5 Webhook Security

- Sign outgoing events using HMAC-SHA256.
- Include timestamps for signature verification.
- Protect against SSRF.
- Block private and loopback destinations unless explicitly allowed.
- Track retries and delivery outcomes.
- Keep endpoint secrets protected.

## 12.6 Data Protection

- Enforce tenant isolation.
- Avoid exposing credentials in logs.
- Restrict original file access.
- Apply secure cookie settings.
- Validate browser origins for cookie-based state changes.
- Define data retention and deletion policies before production onboarding.

---

# 13. Non-Functional Requirements

| Category | Requirement |
|---|---|
| Maintainability | Clear package ownership and dependency boundaries |
| Extensibility | New parsers, AI providers, rules, and agents should be pluggable |
| Reliability | Job retries, lease recovery, and safe reprocessing |
| Security | Tenant isolation, least privilege, secure credentials |
| Performance | Long-running document and AI work should be asynchronous |
| Observability | Structured logs, execution metadata, and future distributed tracing |
| Consistency | Shared service behavior across REST, SDK, MCP, and web |
| Traceability | Evidence, version metadata, and execution history |
| Scalability | Modular monolith with future extraction paths |
| Testability | Unit, integration, API, SDK, MCP, and security tests |
| Compatibility | Versioned public APIs and documented SDK behavior |

---

# 14. Testing Strategy

## 14.1 Unit Tests

Test:

- Document parsers.
- MIME detection.
- OCR and normalization.
- Evidence generation.
- AI output validation.
- Audit rules.
- Workflow step execution.
- Authentication and authorization helpers.
- Webhook signature verification.

## 14.2 Integration Tests

Test:

- MongoDB repositories.
- GridFS storage.
- Job lifecycle.
- AI provider abstraction.
- Audit execution.
- Agent tools and workflows.
- API key authentication.
- Webhook delivery.
- Organization-scoped queries.

## 14.3 API Tests

Test:

- Request validation.
- Response envelope.
- Authentication.
- Authorization.
- Resource ownership.
- Error handling.
- Rate limiting.
- Retry and cancellation behavior.

## 14.4 SDK and MCP Tests

Test:

- Typed SDK operations.
- Error mapping.
- Automatic retry.
- Wait helpers.
- Webhook signature verification.
- MCP tool discovery.
- MCP read/write scope enforcement.
- Hosted and local MCP behavior.

## 14.5 Security Tests

Test:

- Cross-organization document access.
- Cross-organization AI execution.
- Cross-organization audit access.
- Cross-organization agent operations.
- API key scope bypass attempts.
- Session revocation.
- CSRF origin validation.
- MCP permission bypass attempts.
- Webhook SSRF protections.
- Prompt injection and unauthorized tool execution boundaries.

---

# 15. Development Completion Strategy

A milestone is complete only when:

1. Its agreed functional scope is implemented.
2. Application and package boundaries are respected.
3. Public interfaces and internal contracts are documented.
4. OpenAPI and developer documentation are updated where relevant.
5. Unit and integration tests pass.
6. Error handling and logging are implemented.
7. Security requirements for the milestone are addressed.
8. The capability can be demonstrated independently through the web app or API.
9. SDK and MCP behavior is tested when the capability is exposed through those interfaces.
10. The BRD and README reflect the change.

---

# 16. Known Gaps and Roadmap

| Priority | Gap | Current state | Planned direction |
|---|---|---|---|
| P0 | AI, audit, and agent tenant isolation | These records are not fully organization-scoped | Add `orgId`, enforce ownership, and add cross-tenant tests |
| P1 | Production CORS | Current configuration uses wildcard origin | Restrict production origins |
| P1 | CI/CD | Automated pipeline is not implemented | Add lint, type-check, test, build, and deployment checks |
| P1 | Serverless background jobs | Jobs may run inline; delayed retries can wait for a later request | Add scheduled execution or external worker |
| P2 | Monthly quotas | Per-minute limits and usage metering exist | Add organization-level monthly quotas |
| P2 | Observability | Structured JSON logs exist | Add OpenTelemetry traces and metrics |
| P2 | Legacy documents | Older records may lack `orgId` | Define migration or restricted-access policy |
| P3 | Service extraction | API, worker, and webhook processing share runtime resources | Separate workers or services when justified |
| P3 | Dedicated queue | MongoDB-backed queue is currently used | Evaluate Redis/BullMQ only when justified |
| P3 | Object storage | GridFS currently stores original files | Evaluate S3-compatible storage when justified |

---

# 17. Milestone Dependency Order

| Order | Milestone | Dependency |
|---:|---|---|
| 1 | Document Core | Foundational setup |
| 2 | Document Intelligence API | Document Core |
| 3 | Generative AI Engine | Document Core |
| 4 | Configurable Audit Engine | Document Core and AI Engine |
| 5 | Agentic AI Engine | AI Engine and Audit Engine |
| 6 | Developer Platform | Stable APIs and platform services |
| 7 | Web Workspace, Accounts & Governance | Developer Platform and API |
| 8 | Tenant Isolation & Production Readiness | Existing platform and all organization-owned modules |

---

# 18. Release Definition

## 18.1 Current Implemented Release

The current implemented baseline includes:

1. User registration and organization management.
2. Document upload and processing.
3. PDF, DOCX, and image parsing.
4. OCR, layout detection, tables, and evidence.
5. Document classification and extraction.
6. Summarization, Q&A, analysis, and comparison.
7. Configurable audit creation and execution.
8. Evidence-linked findings and human review.
9. Agent workflow execution and approval checkpoints.
10. Scoped API keys and usage metering.
11. TypeScript SDK.
12. Hosted and local MCP.
13. Signed webhooks and delivery logs.
14. Developer console and documentation.
15. Web workspace and platform administration.

## 18.2 Next Release

The next release must prioritize:

1. Organization isolation for AI executions.
2. Organization isolation for audit configurations and runs.
3. Organization isolation for agent workflows and runs.
4. Evidence ownership validation.
5. Cross-tenant security tests.
6. Production CORS restrictions.
7. Reliable background job scheduling.

## 18.3 Production Release Gate

The platform must not be opened to untrusted external organizations until P0 tenant-isolation requirements are implemented and automated tests pass.

---

# 19. Final Development Direction

The platform should continue as a modular monolith with a backend-first package organization.

The immediate priorities are:

1. Complete tenant isolation across all organization-owned resources.
2. Establish clear ownership between deployable applications, backend business modules, platform infrastructure, integrations, and shared contracts.
3. Preserve the existing MongoDB, Express, React, OpenAI Agents SDK, and MCP implementation.
4. Improve background job reliability and production security.
5. Add quotas, CI/CD, and observability.
6. Extract independently deployable services only when operational requirements justify the additional complexity.

**Architecture principle:** Organize the codebase around clear business capabilities and infrastructure boundaries first. Deployment boundaries should follow actual scaling and operational needs—not package names.