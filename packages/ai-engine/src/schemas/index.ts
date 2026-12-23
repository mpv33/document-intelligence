import { z } from 'zod';

const confidenceSchema = z.number().min(0).max(1).default(0.5);
const evidenceIdsSchema = z.array(z.string()).default([]);
const kindSchema = z.enum(['fact', 'inference']).default('inference');

export const aiStatementSchema = z.object({
  text: z.string().min(1),
  kind: kindSchema,
  confidence: confidenceSchema.optional(),
  evidenceIds: evidenceIdsSchema,
});

export const classificationOutputSchema = z.object({
  label: z.string().min(1),
  confidence: confidenceSchema,
  reasoning: z.string().default(''),
  categories: z
    .array(
      z.object({
        label: z.string().min(1),
        confidence: confidenceSchema,
      }),
    )
    .default([]),
  evidenceIds: evidenceIdsSchema,
});

export const extractionFieldSchemaInput = z.object({
  name: z.string().min(1),
  type: z.enum(['string', 'number', 'boolean', 'date', 'string[]']),
  description: z.string().optional(),
  required: z.boolean().optional(),
});

export const extractionOutputSchema = z.object({
  fields: z
    .record(
      z.string(),
      z.object({
        value: z.unknown(),
        kind: kindSchema,
        confidence: confidenceSchema,
        evidenceIds: evidenceIdsSchema,
      }),
    )
    .default({}),
  missingRequired: z.array(z.string()).default([]),
});

export const summaryOutputSchema = z.object({
  summary: z.string().min(1),
  keyPoints: z.array(aiStatementSchema).default([]),
});

export const qaOutputSchema = z.object({
  answer: z.string().min(1),
  grounded: z.boolean().default(true),
  statements: z.array(aiStatementSchema).default([]),
  evidenceIds: evidenceIdsSchema,
});

export const comparisonOutputSchema = z.object({
  summary: z.string().min(1),
  similarities: z.array(aiStatementSchema).default([]),
  differences: z.array(aiStatementSchema).default([]),
});

export const analysisOutputSchema = z.object({
  overview: z.string().min(1),
  findings: z
    .array(
      z.object({
        title: z.string().min(1),
        detail: z.string().min(1),
        kind: kindSchema,
        severity: z.enum(['info', 'low', 'medium', 'high']).default('info'),
        evidenceIds: evidenceIdsSchema,
      }),
    )
    .default([]),
});

export { filterEvidenceIds } from 'evidence-engine';
