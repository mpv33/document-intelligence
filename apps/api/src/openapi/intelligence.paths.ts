import { envelope, errorResponse, idParam, json, ref } from './helpers';

const evidenceIds = { type: 'array', items: { type: 'string' }, description: '`ev_…` IDs from the extracted document' };
const severity = { type: 'string', enum: ['low', 'medium', 'high', 'critical'] };
const limitParam = { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 }, description: 'Max runs (default 20)' };

export const intelligenceSchemas = {
  PromptField: {
    type: 'object',
    properties: {
      name: { type: 'string', example: 'invoiceNumber' },
      type: { type: 'string', enum: ['string', 'number', 'boolean', 'date', 'string[]'] },
      description: { type: 'string' },
    },
  },
  FieldRun: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'fld_…' },
      documentId: { type: 'string' },
      prompt: { type: 'string', example: 'Get the invoice number, vendor, total and due date' },
      fields: { type: 'array', items: ref('PromptField') },
      values: {
        type: 'object',
        additionalProperties: {
          type: 'object',
          properties: {
            value: { nullable: true, description: 'Typed value, or null when the document does not contain it' },
            confidence: {
              type: 'number',
              minimum: 0,
              maximum: 1,
              description: 'Model confidence. Values below 0.85, missing scores, and null values need human approval in the workspace.',
            },
            evidenceIds,
            reason: { type: 'string', description: 'Why the value is null' },
            review: ref('FieldValueReview'),
          },
        },
      },
      provider: { type: 'string' },
      model: { type: 'string' },
      promptVersion: { type: 'string', example: 'custom-fields-interpret@1.0.0 + custom-fields-answer@1.0.0' },
      contextTrimmed: { type: 'boolean', description: 'True when only the most relevant parts of a large document were sent to the model' },
      durationMs: { type: 'integer' },
      createdAt: { type: 'string', format: 'date-time' },
    },
  },
  FieldValueReview: {
    type: 'object',
    description: 'Human-in-the-loop decision on one extracted value',
    properties: {
      status: { type: 'string', enum: ['approved', 'edited', 'rejected'] },
      editedValue: { nullable: true, description: 'Reviewer-corrected value when status is `edited`' },
      note: { type: 'string' },
      reviewedBy: { type: 'string' },
      reviewedAt: { type: 'string', format: 'date-time' },
    },
  },
  DocumentSuggestions: {
    type: 'object',
    description: 'AI-generated prompt hints tailored to this document, without quoting extracted answers',
    properties: {
      documentId: { type: 'string' },
      documentType: { type: 'string', example: 'resume' },
      fieldsPlaceholder: { type: 'string' },
      fieldsSuggestions: { type: 'array', items: { type: 'string' } },
      auditPlaceholder: { type: 'string' },
      auditSuggestions: { type: 'array', items: { type: 'string' } },
      provider: { type: 'string' },
      model: { type: 'string' },
    },
  },
  AiAuditFinding: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'fnd_1' },
      checkId: { type: 'string', example: 'chk_1' },
      description: { type: 'string' },
      severity,
      result: { type: 'string', enum: ['passed', 'failed', 'not_applicable'] },
      explanation: { type: 'string' },
      evidenceIds,
      computed: {
        type: 'object',
        description: 'Present for arithmetic and date checks, which are computed by code',
        properties: { values: { type: 'object' }, left: { nullable: true }, right: { nullable: true } },
      },
      review: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['accepted', 'dismissed'] },
          note: { type: 'string' },
          reviewedBy: { type: 'string' },
          reviewedAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  AiAuditRun: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'aud_…' },
      documentId: { type: 'string' },
      instructions: { type: 'string' },
      templateId: { type: 'string' },
      checks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            description: { type: 'string' },
            severity,
            kind: { type: 'string', enum: ['judgement', 'compare'] },
            comparison: { type: 'object' },
          },
        },
      },
      findings: { type: 'array', items: ref('AiAuditFinding') },
      outcome: { type: 'string', enum: ['passed', 'needs_review', 'failed'] },
      summary: { type: 'string' },
      provider: { type: 'string' },
      model: { type: 'string' },
      promptVersion: { type: 'string' },
      contextTrimmed: { type: 'boolean' },
      durationMs: { type: 'integer' },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  AiAuditTemplate: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'invoice' },
      name: { type: 'string' },
      description: { type: 'string' },
      instructions: { type: 'string' },
    },
  },
  SavedPrompt: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'prm_…' },
      kind: { type: 'string', enum: ['fields', 'audit'] },
      name: { type: 'string' },
      text: { type: 'string' },
      createdAt: { type: 'string', format: 'date-time' },
    },
  },
};

export const intelligencePaths = {
  '/documents/{id}/fields': {
    parameters: [idParam],
    post: {
      tags: ['Custom fields'],
      summary: 'Extract custom fields from a plain-language prompt',
      description:
        'The LLM first turns the prompt into typed fields, then answers each one using only the extracted JSON. Every value cites `evidenceIds`; values not in the document are `null` with a `reason`. Requires the `write` scope.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['prompt'],
          properties: { prompt: { type: 'string', maxLength: 2000, example: 'Get the invoice number, vendor, total and due date' } },
        }),
      },
      responses: {
        201: { description: 'Field run', content: json(envelope(ref('FieldRun'))) },
        400: errorResponse('Invalid prompt'),
        404: errorResponse('Document not found in your organization'),
        409: errorResponse('Extraction has not finished (`details.status` has the current status)'),
        429: errorResponse('Daily AI quota for the organization used up (AI_QUOTA_EXCEEDED)'),
        502: errorResponse('The AI provider failed after retries'),
      },
    },
    get: {
      tags: ['Custom fields'],
      summary: 'List field runs for a document',
      parameters: [limitParam],
      responses: {
        200: { description: 'Field runs, newest first', content: json(envelope({ type: 'array', items: ref('FieldRun') })) },
        404: errorResponse('Document not found in your organization'),
      },
    },
  },
  '/documents/{id}/fields/{runId}/values/{fieldName}': {
    parameters: [
      idParam,
      { name: 'runId', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'fieldName', in: 'path', required: true, schema: { type: 'string' } },
    ],
    patch: {
      tags: ['Custom fields'],
      summary: 'Approve, edit, or reject an extracted value',
      description: 'Records a human review on one value of a field run. Requires the `write` scope.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['status'],
          properties: {
            status: { type: 'string', enum: ['approved', 'edited', 'rejected'] },
            editedValue: { nullable: true, description: 'Required when status is `edited`' },
            note: { type: 'string', maxLength: 500 },
          },
        }),
      },
      responses: {
        200: { description: 'Updated field run', content: json(envelope(ref('FieldRun'))) },
        400: errorResponse('Invalid review'),
        404: errorResponse('Document, run, or field not found'),
      },
    },
  },
  '/documents/{id}/suggestions': {
    parameters: [idParam],
    get: {
      tags: ['Custom fields'],
      summary: 'Get AI prompt suggestions for this document',
      description:
        'Detects the document type and returns placeholder text and suggested prompts for custom fields and AI audits, referring to the document’s own fields and sections. Requires the `write` scope: a cache miss calls the model and counts toward the daily AI quota.',
      responses: {
        200: { description: 'Suggestions', content: json(envelope(ref('DocumentSuggestions'))) },
        403: errorResponse('Key lacks the write scope (INSUFFICIENT_SCOPE)'),
        404: errorResponse('Document not found in your organization'),
        409: errorResponse('Extraction has not finished'),
        429: errorResponse('Daily AI quota for the organization used up (AI_QUOTA_EXCEEDED)'),
      },
    },
  },
  '/audit-templates': {
    get: {
      tags: ['AI audit'],
      summary: 'List starter audit instructions',
      responses: { 200: { description: 'Templates', content: json(envelope({ type: 'array', items: ref('AiAuditTemplate') })) } },
    },
  },
  '/documents/{id}/audits': {
    parameters: [idParam],
    post: {
      tags: ['AI audit'],
      summary: 'Run an AI audit from plain-language instructions',
      description:
        'The LLM turns the instructions into a checklist and evaluates it against the extracted JSON. Arithmetic and date comparisons are computed by code from the values the LLM reads. Pass `instructions`, a `templateId`, or both (instructions win). Requires the `write` scope.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          properties: {
            instructions: { type: 'string', maxLength: 6000, example: 'Total must equal subtotal plus tax. Due date must be after the invoice date.' },
            templateId: { type: 'string', enum: ['invoice', 'contract', 'document-quality'] },
          },
        }),
      },
      responses: {
        201: { description: 'Audit run', content: json(envelope(ref('AiAuditRun'))) },
        400: errorResponse('Missing instructions or unknown template'),
        404: errorResponse('Document not found in your organization'),
        409: errorResponse('Extraction has not finished'),
        429: errorResponse('Daily AI quota for the organization used up (AI_QUOTA_EXCEEDED)'),
        502: errorResponse('The AI provider failed after retries'),
      },
    },
    get: {
      tags: ['AI audit'],
      summary: 'List audit runs for a document',
      parameters: [limitParam],
      responses: {
        200: { description: 'Audit runs, newest first', content: json(envelope({ type: 'array', items: ref('AiAuditRun') })) },
        404: errorResponse('Document not found in your organization'),
      },
    },
  },
  '/audits/{runId}': {
    parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }],
    get: {
      tags: ['AI audit'],
      summary: 'Get one audit run',
      responses: {
        200: { description: 'Audit run', content: json(envelope(ref('AiAuditRun'))) },
        404: errorResponse('Audit run not found in your organization'),
      },
    },
  },
  '/audits/{runId}/findings/{findingId}': {
    parameters: [
      { name: 'runId', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'findingId', in: 'path', required: true, schema: { type: 'string' } },
    ],
    patch: {
      tags: ['AI audit'],
      summary: 'Accept or dismiss a finding',
      description: 'Records the reviewer decision and recomputes the outcome. Dismissed findings no longer count; an accepted failed finding fails the audit.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['status'],
          properties: { status: { type: 'string', enum: ['accepted', 'dismissed'] }, note: { type: 'string', maxLength: 1000 } },
        }),
      },
      responses: {
        200: { description: 'Updated audit run', content: json(envelope(ref('AiAuditRun'))) },
        404: errorResponse('Audit run or finding not found'),
      },
    },
  },
  '/saved-prompts': {
    get: {
      tags: ['Custom fields'],
      summary: 'List saved prompts and audit instructions for your organization',
      parameters: [{ name: 'kind', in: 'query', schema: { type: 'string', enum: ['fields', 'audit'] } }],
      responses: { 200: { description: 'Saved prompts', content: json(envelope({ type: 'array', items: ref('SavedPrompt') })) } },
    },
    post: {
      tags: ['Custom fields'],
      summary: 'Save a prompt or audit instructions',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['kind', 'name', 'text'],
          properties: { kind: { type: 'string', enum: ['fields', 'audit'] }, name: { type: 'string' }, text: { type: 'string' } },
        }),
      },
      responses: { 201: { description: 'Saved', content: json(envelope(ref('SavedPrompt'))) } },
    },
  },
  '/saved-prompts/{id}': {
    parameters: [idParam],
    delete: {
      tags: ['Custom fields'],
      summary: 'Delete a saved prompt',
      responses: { 200: { description: 'Deleted' }, 404: errorResponse('Saved prompt not found') },
    },
  },
};
