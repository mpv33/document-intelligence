/** Shared OpenAPI 3.0 builders used across modular path and schema files. */

export const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

export const json = (schema: object) => ({ 'application/json': { schema } });

export const envelope = (data: object) => ({
  type: 'object',
  properties: {
    success: { type: 'boolean', example: true },
    data,
  },
});

export const errorResponse = (description: string) => ({
  description,
  content: json(ref('ErrorEnvelope')),
});

export const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string' },
  description: 'Resource identifier (e.g. `doc_...` or `job_...`)',
};

export const pageParams = [
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200 }, description: 'Max items to return (1–200)' },
  { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 }, description: 'Number of items to skip' },
];
