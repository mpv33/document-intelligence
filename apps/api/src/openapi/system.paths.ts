import { envelope, json } from './helpers';

export const systemPaths = {
  '/health': {
    get: {
      tags: ['System'],
      summary: 'Health check',
      description: 'Returns API status, active milestone, upload size limit, and configured AI provider/model.',
      responses: {
        200: {
          description: 'Service is healthy',
          content: json(
            envelope({
              type: 'object',
              properties: {
                status: { type: 'string', example: 'ok' },
                milestone: { type: 'string', example: 'configurable-audit-engine' },
                maxSizeBytes: { type: 'integer', example: 5242880 },
                ai: {
                  type: 'object',
                  properties: {
                    provider: { type: 'string', example: 'mock' },
                    model: { type: 'string', example: 'gpt-4o-mini' },
                  },
                },
              },
            }),
          ),
        },
      },
    },
  },
};
