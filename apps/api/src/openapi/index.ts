import { aiPaths } from './ai.paths';
import { auditPaths } from './audit.paths';
import { developerPaths, developerSchemas } from './developer.paths';
import { documentPaths } from './documents.paths';
import { intelligencePaths, intelligenceSchemas } from './intelligence.paths';
import { jobPaths } from './jobs.paths';
import { openApiSchemas } from './schemas';
import { systemPaths } from './system.paths';

const workflowDescription = `
Upload documents, run the 8-stage normalization pipeline, execute grounded Generative AI operations, and audit documents against configurable rules.

### End-to-End API Workflow
1. **Upload** — \`POST /documents\` with multipart \`file\` (PDF, DOCX, or image up to 5 MB). Duplicate files (same SHA-256) return the existing document.
2. **Track Job** — \`GET /jobs?documentId={id}\` or \`GET /documents/{id}\` until status is \`completed\`, \`partial\`, or \`failed\`. Retry failed jobs with \`POST /jobs/{id}/retry\`.
3. **Read Result** — \`GET /documents/{id}/result\` for the canonical \`NormalizedDocument\` (pages, blocks, tables, \`ev_...\` evidence IDs). While processing it returns \`409 RESULT_NOT_READY\` with the current status in \`details.status\`. Preview/download the original via \`GET /documents/{id}/file\` or verify SHA-256 via \`GET /documents/{id}/verify\`.
4. **Custom fields** — \`POST /documents/{id}/fields\` with a plain-language \`prompt\`. The LLM interprets it into typed fields, then answers each from the extracted JSON with evidence IDs (or \`null\` and a reason).
5. **AI audit** — \`POST /documents/{id}/audits\` with plain-language \`instructions\` or a \`templateId\` (\`GET /audit-templates\`). Review findings with \`PATCH /audits/{runId}/findings/{findingId}\`.

### Earlier endpoints
- **Run Generative AI** — Call \`classify\`, \`extract\`, \`summarize\`, \`qa\`, \`analyze\`, or \`compare\` under \`/ai/*\`. Every statement is tagged \`fact\` or \`inference\` and grounded to document \`evidenceIds\`.
- **Audit AI Runs** — \`GET /ai/executions\` lists every AI run with prompt version, model, latency, attempts, and token usage.
- **Configure an Audit** — Start from \`GET /audit/templates\`, then \`POST /audit/configs\` with the fields to extract and the rules to run. \`PUT /audit/configs/{id}\` saves a new version; \`GET /audit/configs/{id}/versions\` shows the history.
- **Run the Audit** — \`POST /audit/runs\` with \`documentId\` and \`configId\`. Deterministic rule findings have \`source: "rule"\`; AI-assisted findings have \`source: "ai"\`. Each finding has a severity, explanation, evidence IDs, and review status. The run stores the config snapshot and rule versions it used.
- **Review Findings** — \`PATCH /audit/runs/{id}/findings/{findingId}\` to confirm, dismiss, or resolve a finding. The outcome is recomputed and the change is added to the run's history (\`GET /audit/runs?documentId={id}\`).

### Authentication
- **API keys:** send \`Authorization: Bearer dik_live_…\` or \`X-API-Key: dik_live_…\`. Scopes: \`read\` (GET), \`write\` (POST/PUT/PATCH/DELETE), \`admin\` (key management and developer routes).
- **Platform super admin key:** the operator's \`PLATFORM_SUPER_ADMIN_KEY\`, sent as \`X-Admin-Token\` or \`Authorization: Bearer\`. It can manage keys, webhooks, and orgs platform-wide and has every scope.
- **Rate limits:** each key (or client IP when unauthenticated) gets a per-minute budget. Responses include \`X-RateLimit-Limit\` and \`X-RateLimit-Remaining\`. Over the limit you get \`429\` with \`Retry-After\`.
- **Webhooks:** verify \`DI-Signature\` on every delivery. See \`POST /webhooks\`.

### Conventions
- **Envelope:** Every JSON response is \`{ "success": true, "data": ... }\` or \`{ "success": false, "error": { "code", "message", "details?" } }\`.
- **Pagination:** List endpoints accept \`limit\` and \`offset\` and return the total count in the \`X-Total-Count\` header.
`.trim();

/** OpenAPI 3.0 description of the v1 API. Served at /api/v1/openapi.json and rendered at /api/v1/docs. */
export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Document Intelligence API',
    version: '1.0.0',
    description: workflowDescription,
  },
  servers: [{ url: '/api/v1' }],
  tags: [
    {
      name: 'System',
      description: 'Service health, active milestone, upload limits, and AI provider status.',
    },
    {
      name: 'Documents',
      description: 'Step 1 & 3 — Upload files, inspect normalized results, download originals, verify checksums, and reprocess.',
    },
    {
      name: 'Jobs',
      description: 'Step 2 — Track asynchronous processing jobs, view retry backoff/errors, and manually retry failed jobs.',
    },
    {
      name: 'Custom fields',
      description: 'Plain-language prompts turned into typed fields answered from the extracted JSON, with evidence. Saved prompts.',
    },
    {
      name: 'AI audit',
      description: 'Plain-language audit instructions turned into a checklist; code-computed arithmetic and date checks; reviewer accept/dismiss.',
    },
    {
      name: 'Generative AI',
      description: 'Step 4 & 5 — Grounded classification, structured extraction, summarization, Q&A, analysis, comparison, and execution logs.',
    },
    {
      name: 'Audit',
      description: 'Step 6–8 — Versioned audit configs, deterministic and AI-assisted rule runs, evidence-linked findings, and human review.',
    },
    {
      name: 'Developer Platform',
      description: 'API keys with scopes, rotation and revocation, per-key usage metering, and credential introspection.',
    },
    {
      name: 'Webhooks',
      description: 'Signed event delivery with retries. Events: document.processed, document.failed, audit.completed, agent.run.*.',
    },
  ],
  paths: {
    ...systemPaths,
    ...documentPaths,
    ...jobPaths,
    ...intelligencePaths,
    ...aiPaths,
    ...auditPaths,
    ...developerPaths,
  },
  components: {
    securitySchemes: {
      ApiKey: { type: 'http', scheme: 'bearer', description: 'API key (`dik_live_…`) as a Bearer token, or send it in `X-API-Key`.' },
      AdminToken: { type: 'apiKey', in: 'header', name: 'X-Admin-Token', description: 'Platform super admin key (`PLATFORM_SUPER_ADMIN_KEY`).' },
    },
    schemas: { ...openApiSchemas, ...developerSchemas, ...intelligenceSchemas },
  },
};

/** Swagger UI page that loads the modular spec above. */
export const swaggerUiHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Document Intelligence API</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: '/api/v1/openapi.json',
        dom_id: '#swagger-ui',
        docExpansion: 'list',
        defaultModelsExpandDepth: 1,
        displayRequestDuration: true,
        filter: true,
      });
    };
  </script>
</body>
</html>`;
