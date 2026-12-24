export const openApiSchemas = {
  Document: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'doc_3f1c0d2e-…' },
      filename: { type: 'string' },
      mimeType: { type: 'string' },
      sizeBytes: { type: 'integer' },
      checksum: { type: 'string' },
      status: { type: 'string', enum: ['queued', 'processing', 'completed', 'partial', 'failed'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
  },
  Job: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      documentId: { type: 'string' },
      type: { type: 'string', enum: ['process'] },
      status: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed'] },
      attempts: { type: 'integer' },
      maxAttempts: { type: 'integer' },
      runAt: { type: 'string', format: 'date-time' },
      lockedUntil: { type: 'string', format: 'date-time' },
      lastError: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' } } },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      completedAt: { type: 'string', format: 'date-time' },
    },
  },
  NormalizedDocument: {
    type: 'object',
    description: 'Canonical result: pages, blocks, tables, evidence, warnings, errors, and stage timings.',
    properties: {
      id: { type: 'string' },
      status: { type: 'string', enum: ['completed', 'partial', 'failed'] },
      source: { type: 'object' },
      metadata: { type: 'object' },
      text: { type: 'string' },
      pages: { type: 'array', items: { type: 'object' } },
      tables: { type: 'array', items: { type: 'object' } },
      evidence: { type: 'array', items: { type: 'object' } },
      warnings: { type: 'array', items: { type: 'object' } },
      errors: { type: 'array', items: { type: 'object' } },
      processing: { type: 'object' },
    },
  },
  IntegrityReport: {
    type: 'object',
    properties: {
      documentId: { type: 'string' },
      sizeBytes: { type: 'integer' },
      sha256: { type: 'string' },
      expectedSha256: { type: 'string' },
      valid: { type: 'boolean' },
    },
  },
  ErrorEnvelope: {
    type: 'object',
    properties: {
      success: { type: 'boolean', example: false },
      error: {
        type: 'object',
        properties: {
          code: { type: 'string', example: 'VALIDATION_ERROR' },
          message: { type: 'string' },
          details: { type: 'object' },
        },
      },
    },
  },
};
