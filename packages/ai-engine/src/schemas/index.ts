import { z } from 'zod';

const evidenceIdsSchema = z.array(z.string()).default([]);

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
