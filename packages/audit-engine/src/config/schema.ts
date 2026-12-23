import type { AuditConfigInput, AuditRule } from 'shared-types';
import { z } from 'zod';
import { isBuiltinField } from '../rules/fields';

const severity = z.enum(['info', 'low', 'medium', 'high', 'critical']);
const comparisonOperator = z.enum(['eq', 'neq', 'lt', 'lte', 'gt', 'gte']);
const fieldRef = z.string().trim().min(1).max(100);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected an ISO date (YYYY-MM-DD).');

const condition = z.object({
  field: fieldRef,
  operator: z.enum(['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'exists', 'not_exists']),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
});

const ruleBase = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Use 1–64 letters, digits, "_" or "-".'),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).optional(),
  enabled: z.boolean().optional(),
  when: condition.optional(),
  version: z.number().int().positive().optional(),
};

const ruleSchema = z.discriminatedUnion('type', [
  z.object({ ...ruleBase, type: z.literal('required_field'), severity, field: fieldRef }),
  z.object({
    ...ruleBase,
    type: z.literal('completeness'),
    severity,
    fields: z.array(fieldRef).min(1).max(50),
    minRatio: z.number().min(0).max(1),
  }),
  z.object({
    ...ruleBase,
    type: z.literal('cross_field'),
    severity,
    left: fieldRef,
    operator: comparisonOperator,
    right: fieldRef,
    tolerance: z.number().min(0).optional(),
  }),
  z.object({
    ...ruleBase,
    type: z.literal('numeric_range'),
    severity,
    field: fieldRef,
    min: z.number().optional(),
    max: z.number().optional(),
  }),
  z.object({
    ...ruleBase,
    type: z.literal('date_range'),
    severity,
    field: fieldRef,
    notBefore: isoDate.optional(),
    notAfter: isoDate.optional(),
  }),
  z.object({
    ...ruleBase,
    type: z.literal('text_pattern'),
    severity,
    pattern: z.string().min(1).max(200),
    flags: z.string().regex(/^[imsu]*$/, 'Allowed flags: i, m, s, u.').optional(),
    mustMatch: z.boolean(),
  }),
  z.object({
    ...ruleBase,
    type: z.literal('field_format'),
    severity,
    field: fieldRef,
    pattern: z.string().min(1).max(200).optional(),
    flags: z.string().regex(/^[imsu]*$/, 'Allowed flags: i, m, s, u.').optional(),
    allowedValues: z.array(z.string().max(200)).min(1).max(100).optional(),
  }),
  z.object({
    ...ruleBase,
    type: z.literal('ai_anomaly'),
    instructions: z.string().trim().min(1).max(1000),
    minSeverity: severity.optional(),
  }),
]);

const extractionField = z.object({
  name: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/, 'Use an identifier such as "totalAmount".'),
  type: z.enum(['string', 'number', 'boolean', 'date', 'string[]']),
  description: z.string().max(300).optional(),
  required: z.boolean().optional(),
});

function referencedFields(rule: AuditRule): string[] {
  const refs: string[] = rule.when ? [rule.when.field] : [];
  switch (rule.type) {
    case 'required_field':
    case 'numeric_range':
    case 'date_range':
    case 'field_format':
      refs.push(rule.field);
      break;
    case 'completeness':
      refs.push(...rule.fields);
      break;
    case 'cross_field':
      refs.push(rule.left, rule.right);
      break;
    default:
      break;
  }
  return refs;
}

export const auditConfigInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().max(1000).optional(),
    extractionSchema: z.array(extractionField).max(50).default([]),
    rules: z.array(ruleSchema).min(1).max(100),
    thresholds: z.object({ failOnSeverity: severity.default('high') }).default({ failOnSeverity: 'high' }),
    dateOrder: z.enum(['auto', 'dmy', 'mdy']).optional(),
  })
  .superRefine((config, ctx) => {
    const fieldNames = new Set<string>();
    config.extractionSchema.forEach((field, index) => {
      if (fieldNames.has(field.name)) {
        ctx.addIssue({ code: 'custom', path: ['extractionSchema', index, 'name'], message: `Duplicate field "${field.name}".` });
      }
      fieldNames.add(field.name);
    });

    const ruleIds = new Set<string>();
    config.rules.forEach((rule, index) => {
      const path = ['rules', index];
      if (ruleIds.has(rule.id)) ctx.addIssue({ code: 'custom', path: [...path, 'id'], message: `Duplicate rule id "${rule.id}".` });
      ruleIds.add(rule.id);

      for (const ref of referencedFields(rule as AuditRule)) {
        if (!isBuiltinField(ref) && !fieldNames.has(ref)) {
          ctx.addIssue({
            code: 'custom',
            path,
            message: `Rule "${rule.id}" references "${ref}", which is neither in extractionSchema nor a built-in field.`,
          });
        }
      }

      if (rule.when && !['exists', 'not_exists'].includes(rule.when.operator) && rule.when.value === undefined) {
        ctx.addIssue({ code: 'custom', path: [...path, 'when', 'value'], message: 'A value is required for comparison operators.' });
      }
      if (rule.type === 'numeric_range') {
        if (rule.min === undefined && rule.max === undefined) {
          ctx.addIssue({ code: 'custom', path, message: 'Set min, max, or both.' });
        } else if (rule.min !== undefined && rule.max !== undefined && rule.min > rule.max) {
          ctx.addIssue({ code: 'custom', path, message: 'min must not exceed max.' });
        }
      }
      if (rule.type === 'date_range') {
        if (!rule.notBefore && !rule.notAfter) {
          ctx.addIssue({ code: 'custom', path, message: 'Set notBefore, notAfter, or both.' });
        } else if (rule.notBefore && rule.notAfter && rule.notBefore > rule.notAfter) {
          ctx.addIssue({ code: 'custom', path, message: 'notBefore must not be after notAfter.' });
        }
      }
      if (rule.type === 'field_format') {
        if (!rule.pattern && !rule.allowedValues) {
          ctx.addIssue({ code: 'custom', path, message: 'Set pattern, allowedValues, or both.' });
        }
        if (rule.pattern) {
          try {
            new RegExp(rule.pattern, rule.flags);
          } catch {
            ctx.addIssue({ code: 'custom', path: [...path, 'pattern'], message: 'Pattern is not a valid regular expression.' });
          }
        }
      }
      if (rule.type === 'text_pattern') {
        try {
          new RegExp(rule.pattern, rule.flags);
        } catch {
          ctx.addIssue({ code: 'custom', path: [...path, 'pattern'], message: 'Pattern is not a valid regular expression.' });
        }
      }
    });
  });

export type AuditConfigInputParsed = z.output<typeof auditConfigInputSchema>;

/** Narrows the parsed schema output to the shared contract type. */
export function toAuditConfigInput(parsed: AuditConfigInputParsed): AuditConfigInput {
  return parsed as AuditConfigInput;
}
