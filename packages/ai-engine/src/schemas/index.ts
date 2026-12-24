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

const promptFieldSchema = z.object({
  name: z.string().min(1).max(80),
  type: z.enum(['string', 'number', 'boolean', 'date', 'string[]']).default('string'),
  description: z.string().max(400).default(''),
});

export const fieldInterpretOutputSchema = z.object({
  fields: z.array(promptFieldSchema).min(1).max(30),
});

const fieldValueOutputSchema = z.object({
  value: z.unknown().optional(),
  confidence: z.number().min(0).max(1).optional(),
  evidenceIds: evidenceIdsSchema,
  reason: z.string().max(400).optional(),
});

export const fieldAnswerOutputSchema = z.object({
  values: z.record(z.string(), fieldValueOutputSchema).default({}),
});

const auditSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']).default('medium');

export const auditPlanOutputSchema = z.object({
  checks: z
    .array(
      z.object({
        description: z.string().min(1).max(400),
        severity: auditSeveritySchema,
        kind: z.enum(['judgement', 'compare']).default('judgement'),
        comparison: z
          .object({
            valueType: z.enum(['number', 'date']),
            left: z.array(z.string().min(1)).min(1).max(10),
            operator: z.enum(['eq', 'gt', 'gte', 'lt', 'lte']),
            right: z.array(z.string().min(1)).min(1).max(10),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(25),
  fields: z.array(promptFieldSchema).max(30).default([]),
});

export const auditEvaluateOutputSchema = z.object({
  values: z.record(z.string(), fieldValueOutputSchema).default({}),
  results: z
    .array(
      z.object({
        checkId: z.string().min(1),
        result: z.enum(['passed', 'failed', 'not_applicable']),
        explanation: z.string().max(1_000).default(''),
        evidenceIds: evidenceIdsSchema,
      }),
    )
    .default([]),
  summary: z.string().max(1_500).default(''),
});

export const suggestionsOutputSchema = z.object({
  documentType: z.string().trim().min(1).max(60).default('document'),
  fieldsPlaceholder: z.string().trim().min(1).max(300),
  fieldsSuggestions: z.array(z.string().trim().min(1).max(200)).min(1).max(5),
  auditPlaceholder: z.string().trim().min(1).max(600),
  auditSuggestions: z.array(z.string().trim().min(1).max(600)).min(1).max(5),
});

export { filterEvidenceIds } from 'evidence-engine';
