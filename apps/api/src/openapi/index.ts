import { developerPaths, developerSchemas } from './developer.paths';
import { documentPaths } from './documents.paths';
import { intelligencePaths, intelligenceSchemas } from './intelligence.paths';
import { jobPaths } from './jobs.paths';
import { openApiSchemas } from './schemas';
import { systemPaths } from './system.paths';

const workflowDescription = `
Upload documents, run the 8-stage normalization pipeline, extract custom fields from plain-language prompts, and run AI audits from plain-language instructions.

### End-to-End API Workflow
1. **Upload** — \`POST /documents\` with multipart \`file\` (PDF, DOCX, or image up to 5 MB). Duplicate files (same SHA-256) return the existing document.
2. **Track Job** — \`GET /jobs?documentId={id}\` or \`GET /documents/{id}\` until status is \`completed\`, \`partial\`, or \`failed\`. Retry failed jobs with \`POST /jobs/{id}/retry\`.
3. **Read Result** — \`GET /documents/{id}/result\` for the canonical \`NormalizedDocument\` (pages, blocks, tables, \`ev_...\` evidence IDs). While processing it returns \`409 RESULT_NOT_READY\` with the current status in \`details.status\`. Preview/download the original via \`GET /documents/{id}/file\` or verify SHA-256 via \`GET /documents/{id}/verify\`.
4. **Custom fields** — \`POST /documents/{id}/fields\` with a plain-language \`prompt\`. The LLM interprets it into typed fields, then answers each from the extracted JSON with evidence IDs (or \`null\` and a reason).
5. **AI audit** — \`POST /documents/{id}/audits\` with plain-language \`instructions\` or a \`templateId\` (\`GET /audit-templates\`). Review findings with \`PATCH /audits/{runId}/findings/{findingId}\`.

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
      name: 'Developer Platform',
      description: 'API keys with scopes, rotation and revocation, per-key usage metering, and credential introspection.',
    },
    {
      name: 'Webhooks',
      description: 'Signed event delivery with retries. Events: document.processed, document.failed.',
    },
  ],
  paths: {
    ...systemPaths,
    ...documentPaths,
    ...jobPaths,
    ...intelligencePaths,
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
