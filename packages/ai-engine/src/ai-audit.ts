import type {
  AiAuditComparison,
  AiAuditFinding,
  AiAuditOutcome,
  AiAuditTemplate,
  PromptFieldValue,
} from 'shared-types';

export const AI_AUDIT_TEMPLATES: AiAuditTemplate[] = [
  {
    id: 'invoice',
    name: 'Invoice',
    description: 'Required invoice details, totals and dates.',
    instructions: [
      '- The document has an invoice number, invoice date, vendor name and total.',
      '- Total must equal subtotal plus tax.',
      '- Due date must be after the invoice date.',
      '- Payment terms are stated.',
    ].join('\n'),
  },
  {
    id: 'contract',
    name: 'Contract',
    description: 'Parties, key dates, governing law, payment terms and signatures.',
    instructions: [
      '- The parties to the agreement are named.',
      '- The effective date is stated.',
      '- Termination date must be after the effective date.',
      '- Governing law is specified.',
      '- Payment or fee terms are defined.',
      '- The contract is signed by both parties.',
    ].join('\n'),
  },
  {
    id: 'document-quality',
    name: 'Document quality',
    description: 'Readability, completeness and placeholder text.',
    instructions: [
      '- The document text is readable and complete, not cut off.',
      '- Every page has extracted text.',
      '- Key dates are present and valid.',
      '- There is no placeholder text such as TBD, XXX or lorem ipsum.',
      '- Tables, if any, have consistent columns.',
    ].join('\n'),
  },
];

const OPERATOR_TEXT: Record<AiAuditComparison['operator'], [string, string]> = {
  eq: ['equals', 'does not equal'],
  gt: ['is greater than', 'is not greater than'],
  gte: ['is at least', 'is less than'],
  lt: ['is less than', 'is not less than'],
  lte: ['is at most', 'is greater than'],
};

const DATE_OPERATOR_TEXT: Record<AiAuditComparison['operator'], [string, string]> = {
  eq: ['is the same day as', 'is not the same day as'],
  gt: ['is after', 'is not after'],
  gte: ['is on or after', 'is before'],
  lt: ['is before', 'is not before'],
  lte: ['is on or before', 'is after'],
};

/** Absolute tolerance for money rounding when comparing sums. */
export const AMOUNT_TOLERANCE = 0.01;

function compareValues(left: number, right: number, operator: AiAuditComparison['operator'], tolerance: number): boolean {
  switch (operator) {
    case 'eq':
      return Math.abs(left - right) <= tolerance;
    case 'gt':
      return left - right > tolerance;
    case 'gte':
      return left - right >= -tolerance;
    case 'lt':
      return right - left > tolerance;
    default:
      return right - left >= -tolerance;
  }
}

function label(names: string[]): string {
  return names.join(' + ');
}

function format(value: string | number): string {
  return typeof value === 'number' ? String(Math.round(value * 100) / 100) : value;
}

export interface ComparisonOutcome {
  result: AiAuditFinding['result'];
  explanation: string;
  evidenceIds: string[];
  computed: NonNullable<AiAuditFinding['computed']>;
}

/** Evaluates a compare check in code from the values the LLM extracted. */
export function evaluateComparison(
  comparison: AiAuditComparison,
  values: Record<string, PromptFieldValue>,
): ComparisonOutcome {
  const names = [...comparison.left, ...comparison.right];
  const evidenceIds = Array.from(new Set(names.flatMap((name) => values[name]?.evidenceIds ?? [])));
  const computedValues: Record<string, string | number | null> = {};
  for (const name of names) {
    const value = values[name]?.value;
    computedValues[name] = typeof value === 'number' || typeof value === 'string' ? value : null;
  }

  const missing = names.filter((name) => computedValues[name] === null);
  if (missing.length > 0) {
    return {
      result: 'not_applicable',
      explanation: `Could not compute: no value found for ${missing.join(', ')}.`,
      evidenceIds,
      computed: { values: computedValues, left: null, right: null },
    };
  }

  if (comparison.valueType === 'date') {
    const leftName = comparison.left[0]!;
    const rightName = comparison.right[0]!;
    const left = String(computedValues[leftName]);
    const right = String(computedValues[rightName]);
    const leftMs = Date.parse(left);
    const rightMs = Date.parse(right);
    if (Number.isNaN(leftMs) || Number.isNaN(rightMs)) {
      return {
        result: 'not_applicable',
        explanation: `Could not compute: ${Number.isNaN(leftMs) ? leftName : rightName} is not a valid date.`,
        evidenceIds,
        computed: { values: computedValues, left, right },
      };
    }
    const passed = compareValues(leftMs, rightMs, comparison.operator, 0);
    const [yes, no] = DATE_OPERATOR_TEXT[comparison.operator];
    return {
      result: passed ? 'passed' : 'failed',
      explanation: `Computed by code: ${leftName} (${left}) ${passed ? yes : no} ${rightName} (${right}).`,
      evidenceIds,
      computed: { values: computedValues, left, right },
    };
  }

  const nonNumeric = names.filter((name) => typeof computedValues[name] !== 'number');
  if (nonNumeric.length > 0) {
    return {
      result: 'not_applicable',
      explanation: `Could not compute: ${nonNumeric.join(', ')} is not a number.`,
      evidenceIds,
      computed: { values: computedValues, left: null, right: null },
    };
  }
  const sum = (side: string[]) => side.reduce((total, name) => total + (computedValues[name] as number), 0);
  const left = sum(comparison.left);
  const right = sum(comparison.right);
  const passed = compareValues(left, right, comparison.operator, AMOUNT_TOLERANCE);
  const [yes, no] = OPERATOR_TEXT[comparison.operator];
  return {
    result: passed ? 'passed' : 'failed',
    explanation: `Computed by code: ${label(comparison.left)} (${format(left)}) ${passed ? yes : no} ${label(comparison.right)} (${format(right)}).`,
    evidenceIds,
    computed: { values: computedValues, left, right },
  };
}

/**
 * Outcome rules:
 * - failed: a failed finding confirmed by a reviewer, or an unreviewed failed finding with high or critical severity.
 * - needs_review: any other unreviewed failed finding, or nothing could be checked (every finding not applicable).
 * - passed: otherwise. Dismissed findings are ignored.
 */
export function deriveAiAuditOutcome(findings: AiAuditFinding[]): AiAuditOutcome {
  const active = findings.filter((finding) => finding.review?.status !== 'dismissed');
  const failed = active.filter((finding) => finding.result === 'failed');
  if (
    failed.some(
      (finding) =>
        finding.review?.status === 'accepted' || finding.severity === 'high' || finding.severity === 'critical',
    )
  ) {
    return 'failed';
  }
  if (failed.length > 0) return 'needs_review';
  if (active.length > 0 && active.every((finding) => finding.result === 'not_applicable')) return 'needs_review';
  return 'passed';
}
