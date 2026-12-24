import { envelope, errorResponse, idParam, json, ref } from './helpers';

export const aiPaths = {
  '/ai/documents/{id}/classify': {
    parameters: [idParam],
    post: {
      tags: ['Generative AI'],
      summary: 'Classify a document',
      description: 'Step 4 of the workflow. Assigns a category label, confidence, reasoning, and grounded `evidenceIds`.',
      requestBody: {
        content: json({
          type: 'object',
          properties: {
            candidateLabels: {
              type: 'array',
              items: { type: 'string' },
              example: ['invoice', 'contract', 'resume', 'report'],
            },
            model: { type: 'string', example: 'gpt-4o-mini' },
          },
        }),
      },
      responses: {
        200: { description: 'Classification result + execution metadata', content: json(envelope(ref('AiResult'))) },
        400: errorResponse('Validation error'),
        404: errorResponse('Document not found'),
        409: errorResponse('Normalized result not ready'),
        502: errorResponse('AI provider or schema validation error'),
      },
    },
  },
  '/ai/documents/{id}/extract': {
    parameters: [idParam],
    post: {
      tags: ['Generative AI'],
      summary: 'Extract structured fields',
      description: 'Extracts typed fields (`string`, `number`, `boolean`, `date`, `string[]`) using a user-defined schema and reports `missingRequired`.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['schema'],
          properties: {
            schema: {
              type: 'array',
              items: ref('ExtractionFieldSchema'),
              minItems: 1,
              example: [
                { name: 'vendor', type: 'string', required: true },
                { name: 'totalAmount', type: 'number', required: true },
                { name: 'invoiceDate', type: 'date' },
              ],
            },
            model: { type: 'string' },
          },
        }),
      },
      responses: {
        200: { description: 'Extraction result + execution metadata', content: json(envelope(ref('AiResult'))) },
        400: errorResponse('Validation error'),
        404: errorResponse('Document not found'),
        409: errorResponse('Normalized result not ready'),
        502: errorResponse('AI provider or schema validation error'),
      },
    },
  },
  '/ai/documents/{id}/summarize': {
    parameters: [idParam],
    post: {
      tags: ['Generative AI'],
      summary: 'Summarize a document',
      description: 'Generates a grounded summary and key points with `fact` vs `inference` labels and `evidenceIds`.',
      requestBody: {
        content: json({
          type: 'object',
          properties: {
            focus: { type: 'string', example: 'payment terms and deliverables' },
            model: { type: 'string' },
          },
        }),
      },
      responses: {
        200: { description: 'Summary result + execution metadata', content: json(envelope(ref('AiResult'))) },
        404: errorResponse('Document not found'),
        409: errorResponse('Normalized result not ready'),
        502: errorResponse('AI provider or schema validation error'),
      },
    },
  },
  '/ai/documents/{id}/qa': {
    parameters: [idParam],
    post: {
      tags: ['Generative AI'],
      summary: 'Ask a question (Q&A)',
      description: 'Answers a question grounded in the normalized document, returning supporting statements with `evidenceIds`.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['question'],
          properties: {
            question: { type: 'string', example: 'What is the total amount due and when is it due?' },
            model: { type: 'string' },
          },
        }),
      },
      responses: {
        200: { description: 'Q&A result + execution metadata', content: json(envelope(ref('AiResult'))) },
        400: errorResponse('Validation error'),
        404: errorResponse('Document not found'),
        409: errorResponse('Normalized result not ready'),
        502: errorResponse('AI provider or schema validation error'),
      },
    },
  },
  '/ai/documents/{id}/analyze': {
    parameters: [idParam],
    post: {
      tags: ['Generative AI'],
      summary: 'Analyze for findings and risks',
      description: 'Produces an overview and severity-tagged findings (`info`, `low`, `medium`, `high`) grounded in document evidence.',
      requestBody: {
        content: json({
          type: 'object',
          properties: {
            instructions: { type: 'string', example: 'Flag missing signatures, unusual clauses, or date mismatches.' },
            model: { type: 'string' },
          },
        }),
      },
      responses: {
        200: { description: 'Analysis result + execution metadata', content: json(envelope(ref('AiResult'))) },
        404: errorResponse('Document not found'),
        409: errorResponse('Normalized result not ready'),
        502: errorResponse('AI provider or schema validation error'),
      },
    },
  },
  '/ai/compare': {
    post: {
      tags: ['Generative AI'],
      summary: 'Compare 2–5 documents',
      description: 'Compares 2 to 5 processed documents and returns grounded similarities and differences.',
      requestBody: {
        required: true,
        content: json({
          type: 'object',
          required: ['documentIds'],
          properties: {
            documentIds: {
              type: 'array',
              items: { type: 'string' },
              minItems: 2,
              maxItems: 5,
              example: ['doc_first_id', 'doc_second_id'],
            },
            focus: { type: 'string', example: 'pricing and SLA terms' },
            model: { type: 'string' },
          },
        }),
      },
      responses: {
        200: { description: 'Comparison result + execution metadata', content: json(envelope(ref('AiResult'))) },
        400: errorResponse('Validation error'),
        404: errorResponse('One or more documents not found'),
        409: errorResponse('One or more normalized results not ready'),
        502: errorResponse('AI provider or schema validation error'),
      },
    },
  },
  '/ai/executions': {
    get: {
      tags: ['Generative AI'],
      summary: 'List AI execution logs',
      description: 'Step 5 of the workflow. Audit log of every AI run (succeeded and failed) with prompt version, latency, attempts, and token usage.',
      parameters: [
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
        { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
        { name: 'documentId', in: 'query', schema: { type: 'string' } },
        {
          name: 'operation',
          in: 'query',
          schema: { type: 'string', enum: ['classify', 'extract', 'summarize', 'qa', 'compare', 'analyze', 'field_interpret', 'field_answer', 'audit_plan', 'audit_evaluate'] },
        },
      ],
      responses: {
        200: {
          description: 'AI executions list. Total count in `X-Total-Count`.',
          content: json(envelope({ type: 'array', items: ref('AiExecutionRecord') })),
        },
        400: errorResponse('Invalid query parameters'),
      },
    },
  },
};
