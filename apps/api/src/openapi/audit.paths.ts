import { envelope, errorResponse, idParam, json, pageParams, ref } from './helpers';

const configIdParam = { ...idParam, description: 'Audit config ID (`acfg_...`)' };
const runIdParam = { ...idParam, description: 'Audit run ID (`arun_...`)' };

const configExample = {
  name: 'Invoice checks',
  extractionSchema: [
    { name: 'vendor', type: 'string', required: true },
    { name: 'invoiceDate', type: 'date' },
    { name: 'dueDate', type: 'date' },
    { name: 'totalAmount', type: 'number', required: true },
  ],
  rules: [
    { id: 'vendor', name: 'Vendor present', type: 'required_field', severity: 'high', field: 'vendor' },
    { id: 'due-after-issue', name: 'Due on or after issue', type: 'cross_field', severity: 'high', left: 'dueDate', operator: 'gte', right: 'invoiceDate' },
    { id: 'total-range', name: 'Total within range', type: 'numeric_range', severity: 'medium', field: 'totalAmount', min: 0, max: 100000 },
    { id: 'has-pages', name: 'Has pages', type: 'numeric_range', severity: 'critical', field: '$pageCount', min: 1 },
    { id: 'billing-anomalies', name: 'AI billing review', type: 'ai_anomaly', instructions: 'Flag totals that do not add up or unusual charges.', minSeverity: 'medium' },
  ],
  thresholds: { failOnSeverity: 'high' },
};

const configBody = {
  required: true,
  content: json({ ...ref('AuditConfigInput'), example: configExample }),
};

export const auditPaths = {
  '/audit/templates': {
    get: {
      tags: ['Audit'],
      summary: 'List built-in audit templates',
      description: 'Step 6a. Ready-made configs (`document-quality`, `invoice`, `contract`). POST a template\'s `config` to `/audit/configs` to create your own editable copy.',
      responses: {
        200: { description: 'Templates', content: json(envelope({ type: 'array', items: ref('AuditTemplate') })) },
      },
    },
  },
  '/audit/configs': {
    get: {
      tags: ['Audit'],
      summary: 'List audit configs',
      description: 'Latest version of each config, most recently updated first. Total in `X-Total-Count`.',
      parameters: pageParams,
      responses: {
        200: { description: 'Configs', content: json(envelope({ type: 'array', items: ref('AuditConfig') })) },
        400: errorResponse('Invalid query parameters'),
      },
    },
    post: {
      tags: ['Audit'],
      summary: 'Create an audit config',
      description:
        'Step 6b. Defines the fields to extract and the rules to run, with no code changes. Every field a rule references must be in `extractionSchema` or a built-in (`$pageCount`, `$tableCount`, `$sizeBytes`, `$filename`, `$mimeType`, `$title`, `$status`, `$textLength`, `$warningCount`, `$errorCount`, `$ocrPageCount`). Starts at version 1.',
      requestBody: configBody,
      responses: {
        201: { description: 'Config created (version 1)', content: json(envelope(ref('AuditConfig'))) },
        400: errorResponse('Invalid config: duplicate rule IDs, unknown field references, bad regex, or empty ranges'),
      },
    },
  },
  '/audit/configs/{id}': {
    parameters: [configIdParam],
    get: {
      tags: ['Audit'],
      summary: 'Get the latest config version',
      responses: {
        200: { description: 'Config', content: json(envelope(ref('AuditConfig'))) },
        404: errorResponse('Config not found'),
      },
    },
    put: {
      tags: ['Audit'],
      summary: 'Update a config (creates a new version)',
      description:
        'Replaces the config and increments `version`. Rules whose definition changed get a new rule `version`; unchanged rules keep theirs. Send `expectedVersion` to reject the update if someone else changed the config first.',
      requestBody: {
        required: true,
        content: json({
          allOf: [ref('AuditConfigInput'), { type: 'object', properties: { expectedVersion: { type: 'integer', minimum: 1 } } }],
        }),
      },
      responses: {
        200: { description: 'Updated config', content: json(envelope(ref('AuditConfig'))) },
        400: errorResponse('Invalid config'),
        404: errorResponse('Config not found'),
        409: errorResponse('AUDIT_CONFIG_VERSION_CONFLICT: config is no longer at expectedVersion'),
      },
    },
    delete: {
      tags: ['Audit'],
      summary: 'Delete a config and its version history',
      description: 'Existing audit runs are kept; each run stores the exact config snapshot it used.',
      responses: { 200: { description: 'Deleted' }, 404: errorResponse('Config not found') },
    },
  },
  '/audit/configs/{id}/versions': {
    parameters: [configIdParam],
    get: {
      tags: ['Audit'],
      summary: 'List config version history',
      description: 'Every saved version, newest first.',
      responses: {
        200: { description: 'Versions', content: json(envelope({ type: 'array', items: ref('AuditConfig') })) },
        404: errorResponse('Config not found'),
      },
    },
  },
  '/audit/configs/{id}/versions/{version}': {
    parameters: [configIdParam, { name: 'version', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }],
    get: {
      tags: ['Audit'],
      summary: 'Get one config version',
      responses: {
        200: { description: 'Config version', content: json(envelope(ref('AuditConfig'))) },
        404: errorResponse('Version not found'),
      },
    },
  },
  '/audit/runs': {
    post: {
      tags: ['Audit'],
      summary: 'Run an audit on a document',
      description:
        'Step 7. Extracts the config\'s fields with AI (skipping any you pass in `fields`), runs deterministic rules, runs `ai_anomaly` rules, and stores the run with the config snapshot and rule versions used. Set `skipAi: true` for a deterministic-only run. AI failures do not fail the request: affected rules report `error` and the outcome is `incomplete`.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['documentId', 'configId'],
          properties: {
            documentId: { type: 'string', example: 'doc_...' },
            configId: { type: 'string', example: 'acfg_...' },
            configVersion: { type: 'integer', minimum: 1, description: 'Defaults to the latest version' },
            fields: { type: 'object', additionalProperties: true, example: { totalAmount: 4500, invoiceDate: '2026-01-15' } },
            skipAi: { type: 'boolean', default: false },
          },
        }),
      },
      responses: {
        201: { description: 'Audit run with findings and summary', content: json(envelope(ref('AuditRun'))) },
        400: errorResponse('Validation error'),
        404: errorResponse('Document, config, or config version not found'),
        409: errorResponse('Document has not finished processing'),
      },
    },
    get: {
      tags: ['Audit'],
      summary: 'List audit runs (audit history)',
      description: 'Newest first. Filter by `documentId` or `configId`. Total in `X-Total-Count`.',
      parameters: [
        ...pageParams,
        { name: 'documentId', in: 'query', schema: { type: 'string' } },
        { name: 'configId', in: 'query', schema: { type: 'string' } },
      ],
      responses: {
        200: { description: 'Runs', content: json(envelope({ type: 'array', items: ref('AuditRun') })) },
        400: errorResponse('Invalid query parameters'),
      },
    },
  },
  '/audit/runs/{id}': {
    parameters: [runIdParam],
    get: {
      tags: ['Audit'],
      summary: 'Get one audit run',
      responses: {
        200: { description: 'Audit run', content: json(envelope(ref('AuditRun'))) },
        404: errorResponse('Run not found'),
      },
    },
  },
  '/audit/runs/{id}/findings/{findingId}': {
    parameters: [runIdParam, { name: 'findingId', in: 'path', required: true, schema: { type: 'string' }, description: 'Finding ID (`fnd_...`)' }],
    patch: {
      tags: ['Audit'],
      summary: 'Review a finding',
      description:
        'Step 8. Sets the finding\'s review status. `dismissed` and `resolved` findings stop counting toward the outcome, which is recomputed. Each change is appended to the run\'s `history`.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: ['open', 'confirmed', 'dismissed', 'resolved'] },
            reviewer: { type: 'string', example: 'auditor@example.com' },
            note: { type: 'string', example: 'Verified against the purchase order.' },
          },
        }),
      },
      responses: {
        200: { description: 'Updated audit run', content: json(envelope(ref('AuditRun'))) },
        400: errorResponse('Validation error'),
        404: errorResponse('Run or finding not found'),
      },
    },
  },
};
