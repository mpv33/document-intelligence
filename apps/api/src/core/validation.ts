import type { z } from 'zod';
import { HttpError } from './http-error';

/** Parses untrusted input (query, params, body). Throws a 400 `VALIDATION_ERROR` with the failing fields. */
export function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Request validation failed.', {
      issues: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return result.data;
}
