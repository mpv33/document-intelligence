import type {
  AuditRuleOutcome,
  CompletenessRule,
  CrossFieldRule,
  DateRangeRule,
  DeterministicAuditRule,
  FieldFormatRule,
  NumericRangeRule,
  RequiredFieldRule,
  TextPatternRule,
} from 'shared-types';
import {
  type AuditContext,
  OPERATOR_TEXT,
  compareValues,
  formatValue,
  isPresent,
  resolveField,
  collapseSpaces,
  toDateValue,
  toNumber,
} from './fields';

export interface RuleEvaluation {
  outcome: AuditRuleOutcome;
  message: string;
  finding?: {
    explanation: string;
    fields: string[];
    evidenceIds: string[];
  };
}

const MAX_PATTERN_EVIDENCE = 5;

function unavailable(field: string, reason: string): RuleEvaluation {
  return { outcome: 'error', message: `Field "${field}" could not be extracted: ${reason}` };
}

function requiredField(rule: RequiredFieldRule, ctx: AuditContext): RuleEvaluation {
  const field = resolveField(ctx, rule.field);
  if (field.unavailable) return unavailable(rule.field, field.unavailable);
  if (isPresent(field.value)) {
    return { outcome: 'passed', message: `${rule.field} is present: ${formatValue(field.value)}.` };
  }
  return {
    outcome: 'failed',
    message: `${rule.field} is missing.`,
    finding: {
      explanation: `Required field "${rule.field}" is missing or empty.`,
      fields: [rule.field],
      evidenceIds: [],
    },
  };
}

function completeness(rule: CompletenessRule, ctx: AuditContext): RuleEvaluation {
  const resolved = rule.fields.map((name) => resolveField(ctx, name));
  const broken = resolved.find((field) => field.unavailable);
  if (broken?.unavailable) return unavailable(broken.name, broken.unavailable);

  const present = resolved.filter((field) => isPresent(field.value));
  const missing = resolved.filter((field) => !isPresent(field.value)).map((field) => field.name);
  const ratio = present.length / rule.fields.length;
  const summary = `${present.length}/${rule.fields.length} fields present (${Math.round(ratio * 100)}%, threshold ${Math.round(rule.minRatio * 100)}%)`;

  if (ratio >= rule.minRatio) return { outcome: 'passed', message: `${summary}.` };
  return {
    outcome: 'failed',
    message: `${summary}.`,
    finding: {
      explanation: `Only ${summary}. Missing: ${missing.join(', ')}.`,
      fields: missing,
      evidenceIds: present.flatMap((field) => field.evidenceIds),
    },
  };
}

function crossField(rule: CrossFieldRule, ctx: AuditContext): RuleEvaluation {
  const left = resolveField(ctx, rule.left);
  const right = resolveField(ctx, rule.right);
  if (left.unavailable) return unavailable(rule.left, left.unavailable);
  if (right.unavailable) return unavailable(rule.right, right.unavailable);

  const missing = [left, right].filter((field) => !isPresent(field.value)).map((field) => field.name);
  if (missing.length > 0) {
    return { outcome: 'skipped', message: `Skipped: ${missing.join(' and ')} missing.` };
  }

  const expectation = `${rule.left} (${formatValue(left.value)}) to be ${OPERATOR_TEXT[rule.operator]} ${rule.right} (${formatValue(right.value)})`;
  const result = compareValues(left.value, rule.operator, right.value, rule.tolerance ?? 0, ctx.dateOrder);
  if (result === undefined) {
    return { outcome: 'error', message: `Cannot compare ${formatValue(left.value)} with ${formatValue(right.value)}.` };
  }
  if (result) return { outcome: 'passed', message: `As expected, ${expectation.replace(' to be ', ' is ')}.` };
  return {
    outcome: 'failed',
    message: `Expected ${expectation}.`,
    finding: {
      explanation: `Expected ${expectation}${rule.tolerance ? ` within ±${rule.tolerance}` : ''}.`,
      fields: [rule.left, rule.right],
      evidenceIds: [...left.evidenceIds, ...right.evidenceIds],
    },
  };
}

function rangeFinding(field: string, explanation: string, evidenceIds: string[]): RuleEvaluation {
  return { outcome: 'failed', message: explanation, finding: { explanation, fields: [field], evidenceIds } };
}

function numericRange(rule: NumericRangeRule, ctx: AuditContext): RuleEvaluation {
  const field = resolveField(ctx, rule.field);
  if (field.unavailable) return unavailable(rule.field, field.unavailable);
  if (!isPresent(field.value)) return { outcome: 'skipped', message: `Skipped: ${rule.field} missing.` };

  const value = toNumber(field.value);
  if (value === undefined) {
    return rangeFinding(rule.field, `${rule.field} is not a number: ${formatValue(field.value)}.`, field.evidenceIds);
  }
  if (rule.min !== undefined && value < rule.min) {
    return rangeFinding(rule.field, `${rule.field} is ${value}, below the minimum of ${rule.min}.`, field.evidenceIds);
  }
  if (rule.max !== undefined && value > rule.max) {
    return rangeFinding(rule.field, `${rule.field} is ${value}, above the maximum of ${rule.max}.`, field.evidenceIds);
  }
  return { outcome: 'passed', message: `${rule.field} is ${value}, within range.` };
}

function dateRange(rule: DateRangeRule, ctx: AuditContext): RuleEvaluation {
  const field = resolveField(ctx, rule.field);
  if (field.unavailable) return unavailable(rule.field, field.unavailable);
  if (!isPresent(field.value)) return { outcome: 'skipped', message: `Skipped: ${rule.field} missing.` };

  const value = toDateValue(field.value, ctx.dateOrder);
  if (value === undefined) {
    return rangeFinding(rule.field, `${rule.field} is not a valid date: ${formatValue(field.value)}.`, field.evidenceIds);
  }
  const shown = new Date(value).toISOString().slice(0, 10);
  const notBefore = rule.notBefore ? toDateValue(rule.notBefore, ctx.dateOrder) : undefined;
  const notAfter = rule.notAfter ? toDateValue(rule.notAfter, ctx.dateOrder) : undefined;
  if (notBefore !== undefined && value < notBefore) {
    return rangeFinding(rule.field, `${rule.field} is ${shown}, before ${rule.notBefore}.`, field.evidenceIds);
  }
  if (notAfter !== undefined && value > notAfter) {
    return rangeFinding(rule.field, `${rule.field} is ${shown}, after ${rule.notAfter}.`, field.evidenceIds);
  }
  return { outcome: 'passed', message: `${rule.field} is ${shown}, within range.` };
}

function textPattern(rule: TextPatternRule, ctx: AuditContext): RuleEvaluation {
  const flags = (rule.flags ?? '').replace(/[gy]/g, '');
  const regex = new RegExp(rule.pattern, flags);
  const matched = regex.test(ctx.document.text);
  const shown = `/${rule.pattern}/${flags}`;

  if (rule.mustMatch) {
    if (matched) return { outcome: 'passed', message: `Found required text ${shown}.` };
    return {
      outcome: 'failed',
      message: `Required text ${shown} not found.`,
      finding: { explanation: `The document does not contain required text matching ${shown}.`, fields: [], evidenceIds: [] },
    };
  }

  if (!matched) return { outcome: 'passed', message: `Prohibited text ${shown} not present.` };
  const evidenceIds = ctx.document.evidence
    .filter((item) => item.text && regex.test(item.text))
    .slice(0, MAX_PATTERN_EVIDENCE)
    .map((item) => item.id);
  return {
    outcome: 'failed',
    message: `Prohibited text ${shown} found.`,
    finding: { explanation: `The document contains prohibited text matching ${shown}.`, fields: [], evidenceIds },
  };
}

function fieldFormat(rule: FieldFormatRule, ctx: AuditContext): RuleEvaluation {
  const field = resolveField(ctx, rule.field);
  if (field.unavailable) return unavailable(rule.field, field.unavailable);
  if (!isPresent(field.value)) return { outcome: 'skipped', message: `Skipped: ${rule.field} missing.` };

  const values = (Array.isArray(field.value) ? field.value : [field.value])
    .filter((v) => isPresent(v))
    .map((v) => collapseSpaces(String(v)));
  const fail = (explanation: string): RuleEvaluation =>
    rangeFinding(rule.field, explanation, field.evidenceIds);

  if (rule.allowedValues) {
    const allowed = new Set(rule.allowedValues.map((v) => collapseSpaces(v).toLowerCase()));
    const bad = values.filter((v) => !allowed.has(v.toLowerCase()));
    if (bad.length) {
      return fail(`${rule.field} is ${formatValue(bad[0])}, not one of: ${rule.allowedValues.join(', ')}.`);
    }
  }
  if (rule.pattern) {
    const regex = new RegExp(rule.pattern, (rule.flags ?? '').replace(/[gy]/g, ''));
    const bad = values.filter((v) => !regex.test(v));
    if (bad.length) {
      return fail(`${rule.field} is ${formatValue(bad[0])}, which does not match the expected format /${rule.pattern}/.`);
    }
  }
  return { outcome: 'passed', message: `${rule.field} has a valid format: ${formatValue(field.value)}.` };
}

export function evaluateDeterministicRule(rule: DeterministicAuditRule, ctx: AuditContext): RuleEvaluation {
  switch (rule.type) {
    case 'required_field':
      return requiredField(rule, ctx);
    case 'completeness':
      return completeness(rule, ctx);
    case 'cross_field':
      return crossField(rule, ctx);
    case 'numeric_range':
      return numericRange(rule, ctx);
    case 'date_range':
      return dateRange(rule, ctx);
    case 'text_pattern':
      return textPattern(rule, ctx);
    case 'field_format':
      return fieldFormat(rule, ctx);
  }
}
