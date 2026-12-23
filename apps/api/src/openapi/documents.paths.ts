import { envelope, errorResponse, idParam, json, pageParams, ref } from './helpers';

export const documentPaths = {
  '/documents': {
    get: {
      tags: ['Documents'],
      summary: 'List documents',
      description: 'Returns documents newest first (without the heavy `result` payload). Total count is returned in the `X-Total-Count` header.',
      parameters: [
        ...pageParams,
        {
          name: 'status',
          in: 'query',
          schema: { type: 'string', enum: ['queued', 'processing', 'completed', 'partial', 'failed'] },
          description: 'Filter by processing status',
        },
      ],
      responses: {
        200: {
          description: 'Documents list. Total count in `X-Total-Count`.',
          content: json(envelope({ type: 'array', items: ref('Document') })),
        },
        400: errorResponse('Invalid query parameters'),
      },
    },
    post: {
      tags: ['Documents'],
      summary: 'Upload a document',
      description:
        'Step 1 of the workflow. Uploads a PDF, DOCX, or image (<= 5 MB), stores the original in GridFS, and queues a processing job. Duplicate files (matching SHA-256) return the existing document.',
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file'],
              properties: { file: { type: 'string', format: 'binary' } },
            },
          },
        },
      },
      responses: {
        201: {
          description: 'Document created (or existing document returned for an identical SHA-256)',
          content: json(envelope(ref('Document'))),
        },
        400: errorResponse('File missing or invalid multipart upload'),
        413: errorResponse('File exceeds the 5 MB limit'),
      },
    },
  },
  '/documents/{id}': {
    parameters: [idParam],
    get: {
      tags: ['Documents'],
      summary: 'Get document metadata',
      description: 'Poll this endpoint (or `/jobs?documentId={id}`) until `status` is `completed`, `partial`, or `failed`.',
      responses: {
        200: { description: 'Document metadata', content: json(envelope(ref('Document'))) },
        404: errorResponse('Document not found'),
      },
    },
    delete: {
      tags: ['Documents'],
      summary: 'Delete a document',
      description: 'Removes the document record, normalized result, original GridFS file, and associated jobs.',
      responses: {
        200: { description: 'Deleted' },
        404: errorResponse('Document not found'),
      },
    },
  },
  '/documents/{id}/result': {
    parameters: [idParam],
    get: {
      tags: ['Documents'],
      summary: 'Get normalized result',
      description: 'Step 3 of the workflow. Returns the canonical `NormalizedDocument` (pages, blocks, tables, evidence IDs, warnings, errors, stage timings).',
      responses: {
        200: { description: 'Normalized result', content: json(envelope(ref('NormalizedDocument'))) },
        404: errorResponse('Document not found'),
        409: errorResponse('Document is still processing'),
      },
    },
  },
  '/documents/{id}/file': {
    parameters: [
      idParam,
      { name: 'download', in: 'query', schema: { type: 'string', enum: ['1'] }, description: 'Set to `1` to force download as attachment' },
    ],
    get: {
      tags: ['Documents'],
      summary: 'Download or preview original file',
      description: 'Streams the original uploaded file from GridFS (inline for PDF/images, attachment otherwise; `?download=1` forces download).',
      responses: {
        200: { description: 'Original file bytes' },
        404: errorResponse('Original file not stored'),
      },
    },
  },
  '/documents/{id}/verify': {
    parameters: [idParam],
    get: {
      tags: ['Documents'],
      summary: 'Verify file integrity',
      description: 'Recomputes SHA-256 of the stored GridFS original and compares it against the processed document checksum.',
      responses: {
        200: { description: 'Integrity report', content: json(envelope(ref('IntegrityReport'))) },
        404: errorResponse('Document or original file not found'),
        409: errorResponse('Document is still processing'),
      },
    },
  },
  '/documents/{id}/reprocess': {
    parameters: [idParam],
    post: {
      tags: ['Documents'],
      summary: 'Reprocess a document',
      description: 'Queues a fresh processing job for an existing document. Returns `409` if a job is already queued or running.',
      responses: {
        202: { description: 'Processing job queued', content: json(envelope(ref('Job'))) },
        404: errorResponse('Document not found'),
        409: errorResponse('A job is already active for this document'),
      },
    },
  },
};
