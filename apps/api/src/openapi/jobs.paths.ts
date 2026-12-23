import { envelope, errorResponse, idParam, json, pageParams, ref } from './helpers';

export const jobPaths = {
  '/jobs': {
    get: {
      tags: ['Jobs'],
      summary: 'List processing jobs',
      description: 'Step 2 of the workflow. Lists jobs newest first; filter by `documentId` or `status` to track processing progress.',
      parameters: [
        ...pageParams,
        {
          name: 'status',
          in: 'query',
          schema: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed'] },
          description: 'Filter by job status',
        },
        { name: 'documentId', in: 'query', schema: { type: 'string' }, description: 'Filter jobs for a specific document' },
      ],
      responses: {
        200: {
          description: 'Jobs list. Total count in `X-Total-Count`.',
          content: json(envelope({ type: 'array', items: ref('Job') })),
        },
        400: errorResponse('Invalid query parameters'),
      },
    },
  },
  '/jobs/{id}': {
    parameters: [idParam],
    get: {
      tags: ['Jobs'],
      summary: 'Get one job',
      description: 'Returns job status, attempt count, backoff `runAt`, lease expiry, and `lastError` if failed.',
      responses: {
        200: { description: 'Job details', content: json(envelope(ref('Job'))) },
        404: errorResponse('Job not found'),
      },
    },
  },
  '/jobs/{id}/retry': {
    parameters: [idParam],
    post: {
      tags: ['Jobs'],
      summary: 'Retry a failed job',
      description: 'Resets attempts and re-queues a `failed` job. Returns `409` if the job is not failed or another job is already active.',
      responses: {
        202: { description: 'Job re-queued', content: json(envelope(ref('Job'))) },
        404: errorResponse('Job not found'),
        409: errorResponse('Job is not failed, or another job is active'),
      },
    },
  },
};
