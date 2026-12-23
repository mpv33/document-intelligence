import { describe, expect, it } from 'vitest';
import {
  AUDIT_TEMPLATES,
  AuditReviewError,
  applyReview,
  assignRuleVersions,
  auditConfigInputSchema,
  evaluateAudit,
  toDateValue,
  toNumber,
} from 'audit-engine';
import type { AuditConfig, AuditFieldValue, AuditRule, AuditRun, NormalizedDocument } from 'shared-types';

const TEXT = 'INVOICE #1042. Vendor: Acme Corp. Total Amount Due: $4,500.00. Signed by J. Doe.';

function makeDocument(text = TEXT): NormalizedDocument {
  return {
    id: 'doc_1',
    source: { filename: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: 2048, checksum: 'sum' },
    status: 'completed',
    metadata: { pageCount: 1, title: 'Invoice' },
    pages: [{ pageNumber: 1, text, isScanned: false, ocrApplied: false, blocks: [], tables: [], evidenceIds: ['ev_1', 'ev_2'] }],
    text,
    tables: [],
    evidence: [
      { id: 'ev_1', documentId: 'doc_1', source: 'embedded-text', location: { pageNumber: 1 }, text: 'INVOICE #1042. Vendor: Acme Corp.' },
      { id: 'ev_2', documentId: 'doc_1', source: 'embedded-text', location: { pageNumber: 1 }, text: 'Total Amount Due: $4,500.00.' },
    ],
    warnings: [],
    errors: [],
    processing: { stages: [], startedAt: '', completedAt: '', durationMs: 1 },
  };
}

const field = (value: unknown, evidenceIds: string[] = []): AuditFieldValue => ({ value, source: 'ai', evidenceIds });

function makeConfig(rules: AuditRule[], failOnSeverity: AuditConfig['thresholds']['failOnSeverity'] = 'high'): AuditConfig {
  return {
    id: 'acfg_test',
    version: 1,
    name: 'Test',
    extractionSchema: [
      { name: 'vendor', type: 'string' },
      { name: 'invoiceDate', type: 'date' },
      { name: 'dueDate', type: 'date' },
      { name: 'subtotal', type: 'number' },
      { name: 'totalAmount', type: 'number' },
      { name: 'poNumber', type: 'string' },
    ],
    rules: assignRuleVersions(rules),
    thresholds: { failOnSeverity },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const FIELDS: Record<string, AuditFieldValue> = {
  vendor: field('Acme Corp', ['ev_1']),
  invoiceDate: field('2026-01-15', ['ev_1']),
  dueDate: field('2026-01-10', ['ev_1']),
  subtotal: field('$4,000.00', ['ev_2']),
  totalAmount: field('$4,500.00', ['ev_2', 'ev_unknown']),
};

const RULES: AuditRule[] = [
  { id: 'vendor', name: 'Vendor present', type: 'required_field', severity: 'high', field: 'vendor' },
  { id: 'po', name: 'PO number present', type: 'required_field', severity: 'medium', field: 'poNumber' },
  { id: 'complete', name: 'Mostly complete', type: 'completeness', severity: 'low', fields: ['vendor', 'poNumber', 'totalAmount'], minRatio: 0.9 },
  { id: 'due-order', name: 'Due after issue', type: 'cross_field', severity: 'high', left: 'dueDate', operator: 'gte', right: 'invoiceDate' },
  { id: 'total-gte-sub', name: 'Total covers subtotal', type: 'cross_field', severity: 'medium', left: 'totalAmount', operator: 'gte', right: 'subtotal' },
  { id: 'total-range', name: 'Total range', type: 'numeric_range', severity: 'high', field: 'totalAmount', min: 0, max: 1000 },
  { id: 'date-range', name: 'Date range', type: 'date_range', severity: 'low', field: 'invoiceDate', notBefore: '2025-01-01', notAfter: '2026-12-31' },
  { id: 'signed', name: 'Signed', type: 'text_pattern', severity: 'high', pattern: 'signed by', flags: 'i', mustMatch: true },
  { id: 'no-acme', name: 'No Acme', type: 'text_pattern', severity: 'info', pattern: 'acme', flags: 'i', mustMatch: false },
  { id: 'pages', name: 'Has pages', type: 'numeric_range', severity: 'critical', field: '$pageCount', min: 1 },
];

describe('audit-engine value parsing', () => {
  it('parses currency strings and dates', () => {
    expect(toNumber('$4,500.00')).toBe(4500);
    expect(toNumber('USD 120')).toBe(120);
    expect(toNumber('abc')).toBeUndefined();
    expect(toDateValue('2026-02-15')).toBe(Date.UTC(2026, 1, 15));
    expect(toDateValue('February 15, 2026')).toBe(Date.UTC(2026, 1, 15));
    expect(toDateValue('not a date')).toBeUndefined();
  });
});

describe('audit-engine config validation', () => {
  it('accepts every built-in template', () => {
    for (const template of AUDIT_TEMPLATES) {
      const parsed = auditConfigInputSchema.safeParse(template.config);
      expect(parsed.success, template.id).toBe(true);
    }
  });

  it('rejects duplicate ids, unknown fields, bad regex, and empty ranges', () => {
    const parsed = auditConfigInputSchema.safeParse({
      name: 'Bad',
      extractionSchema: [{ name: 'total', type: 'number' }],
      rules: [
        { id: 'a', name: 'A', type: 'required_field', severity: 'high', field: 'missingField' },
        { id: 'a', name: 'A2', type: 'text_pattern', severity: 'low', pattern: '(', mustMatch: true },
        { id: 'b', name: 'B', type: 'numeric_range', severity: 'low', field: 'total' },
      ],
    });
    expect(parsed.success).toBe(false);
    const messages = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    expect(messages.some((m) => m.includes('Duplicate rule id'))).toBe(true);
    expect(messages.some((m) => m.includes('missingField'))).toBe(true);
    expect(messages.some((m) => m.includes('regular expression'))).toBe(true);
    expect(messages.some((m) => m.includes('Set min, max'))).toBe(true);
  });
});

describe('audit-engine rule evaluation', () => {
  const config = makeConfig(RULES);
  const evaluation = evaluateAudit({ config, document: makeDocument(), fields: FIELDS });
  const outcome = (id: string) => evaluation.ruleResults.find((r) => r.ruleId === id)?.outcome;

  it('evaluates every rule type', () => {
    expect(outcome('vendor')).toBe('passed');
    expect(outcome('po')).toBe('failed');
    expect(outcome('complete')).toBe('failed');
    expect(outcome('due-order')).toBe('failed');
    expect(outcome('total-gte-sub')).toBe('passed');
    expect(outcome('total-range')).toBe('failed');
    expect(outcome('date-range')).toBe('passed');
    expect(outcome('signed')).toBe('passed');
    expect(outcome('no-acme')).toBe('failed');
    expect(outcome('pages')).toBe('passed');
  });

  it('links findings to evidence, rule versions, and severity', () => {
    const range = evaluation.findings.find((f) => f.ruleId === 'total-range');
    expect(range).toMatchObject({ source: 'rule', severity: 'high', ruleVersion: 1, fields: ['totalAmount'] });
    expect(range?.evidenceIds).toEqual(['ev_2']);
    expect(range?.explanation).toContain('above the maximum of 1000');

    const prohibited = evaluation.findings.find((f) => f.ruleId === 'no-acme');
    expect(prohibited?.evidenceIds).toEqual(['ev_1']);
    expect(evaluation.findings.every((f) => f.review.status === 'open')).toBe(true);
  });

  it('aggregates a failed outcome when an active finding meets the threshold', () => {
    expect(evaluation.summary.outcome).toBe('failed');
    expect(evaluation.summary.reviewState).toBe('pending');
    expect(evaluation.summary.rules.total).toBe(RULES.length);
    expect(evaluation.summary.findings.bySource).toEqual({ rule: 5, ai: 0 });
  });

  it('is reproducible for identical input', () => {
    const again = evaluateAudit({ config, document: makeDocument(), fields: FIELDS });
    expect(again).toEqual(evaluation);
  });

  it('skips disabled rules and rules whose condition is not met', () => {
    const result = evaluateAudit({
      config: makeConfig([
        { id: 'off', name: 'Off', type: 'required_field', severity: 'high', field: 'poNumber', enabled: false },
        { id: 'cond', name: 'Cond', type: 'required_field', severity: 'high', field: 'poNumber', when: { field: 'totalAmount', operator: 'gt', value: 10000 } },
        { id: 'cond-met', name: 'Cond met', type: 'required_field', severity: 'low', field: 'poNumber', when: { field: 'vendor', operator: 'eq', value: 'acme corp' } },
      ]),
      document: makeDocument(),
      fields: FIELDS,
    });
    expect(result.ruleResults.map((r) => r.outcome)).toEqual(['skipped', 'skipped', 'failed']);
    expect(result.summary.outcome).toBe('passed_with_findings');
  });

  it('validates field formats by pattern and allowed values', () => {
    const result = evaluateAudit({
      config: makeConfig([
        { id: 'vendor-ok', name: 'Vendor', type: 'field_format', severity: 'high', field: 'vendor', allowedValues: ['ACME CORP', 'Globex'] },
        { id: 'vendor-bad', name: 'Vendor', type: 'field_format', severity: 'high', field: 'vendor', allowedValues: ['Globex'] },
        { id: 'date-iso', name: 'ISO date', type: 'field_format', severity: 'low', field: 'invoiceDate', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        { id: 'po-missing', name: 'PO', type: 'field_format', severity: 'low', field: 'poNumber', pattern: '^PO-\\d+$' },
      ]),
      document: makeDocument(),
      fields: FIELDS,
    });
    expect(result.ruleResults.map((r) => r.outcome)).toEqual(['passed', 'failed', 'passed', 'skipped']);
    expect(result.findings[0]?.evidenceIds).toEqual(['ev_1']);
    expect(
      auditConfigInputSchema.safeParse({
        name: 'x',
        extractionSchema: [{ name: 'a', type: 'string' }],
        rules: [{ id: 'f', name: 'F', type: 'field_format', severity: 'low', field: 'a' }],
      }).success,
    ).toBe(false);
  });

  it('reports error and an incomplete outcome when extraction failed', () => {
    const result = evaluateAudit({
      config: makeConfig([{ id: 'vendor', name: 'Vendor', type: 'required_field', severity: 'high', field: 'vendor' }]),
      document: makeDocument(),
      fields: {},
      unavailableFields: { vendor: 'PROVIDER_DOWN: Upstream failure' },
    });
    expect(result.ruleResults[0]?.outcome).toBe('error');
    expect(result.findings).toHaveLength(0);
    expect(result.summary.outcome).toBe('incomplete');
  });

  it('turns AI analysis into AI findings, filtered by minimum severity and known evidence', () => {
    const rules: AuditRule[] = [
      { id: 'ai', name: 'AI review', type: 'ai_anomaly', instructions: 'Find anomalies', minSeverity: 'medium' },
      { id: 'ai-down', name: 'AI down', type: 'ai_anomaly', instructions: 'Find anomalies' },
      { id: 'ai-skipped', name: 'AI skipped', type: 'ai_anomaly', instructions: 'Find anomalies' },
    ];
    const result = evaluateAudit({
      config: makeConfig(rules),
      document: makeDocument(),
      fields: FIELDS,
      aiOutcomes: {
        ai: {
          analysis: {
            overview: 'Two issues',
            findings: [
              { title: 'Total mismatch', detail: 'Total exceeds subtotal by 12.5%.', kind: 'inference', severity: 'high', evidenceIds: ['ev_2', 'ev_fake'] },
              { title: 'Minor', detail: 'Formatting.', kind: 'fact', severity: 'low', evidenceIds: [] },
            ],
          },
        },
        'ai-down': { error: { code: 'PROVIDER_DOWN', message: 'Upstream failure' } },
      },
    });

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      id: 'fnd_ai_1',
      source: 'ai',
      aiKind: 'inference',
      severity: 'high',
      evidenceIds: ['ev_2'],
    });
    expect(result.ruleResults.map((r) => r.outcome)).toEqual(['failed', 'error', 'skipped']);
    expect(result.summary.findings.bySource.ai).toBe(1);
  });
});

describe('audit-engine review and versioning', () => {
  it('recomputes the outcome after review and records history', () => {
    const config = makeConfig([{ id: 'vendor', name: 'Vendor', type: 'required_field', severity: 'critical', field: 'poNumber' }]);
    const evaluation = evaluateAudit({ config, document: makeDocument(), fields: FIELDS });
    const run: AuditRun = {
      id: 'arun_1',
      documentId: 'doc_1',
      configId: config.id,
      configVersion: 1,
      configSnapshot: config,
      fields: FIELDS,
      ...evaluation,
      warnings: [],
      aiExecutionIds: [],
      history: [],
      durationMs: 1,
      createdAt: '',
      updatedAt: '',
    };
    expect(run.summary.outcome).toBe('failed');

    const reviewed = applyReview(run, 'fnd_vendor', { status: 'dismissed', reviewer: 'alex', note: 'PO not required' }, 'T1');
    expect(reviewed.findings[0]?.review).toEqual({ status: 'dismissed', reviewer: 'alex', note: 'PO not required', updatedAt: 'T1' });
    expect(reviewed.summary.outcome).toBe('passed');
    expect(reviewed.summary.reviewState).toBe('reviewed');
    expect(reviewed.history).toEqual([
      { at: 'T1', type: 'finding_reviewed', findingId: 'fnd_vendor', fromStatus: 'open', toStatus: 'dismissed', reviewer: 'alex', note: 'PO not required' },
    ]);
    expect(run.findings[0]?.review.status).toBe('open');

    expect(() => applyReview(run, 'fnd_missing', { status: 'confirmed' })).toThrow(AuditReviewError);
  });

  it('bumps only the versions of changed rules', () => {
    const v1 = assignRuleVersions([
      { id: 'a', name: 'A', type: 'required_field', severity: 'high', field: 'vendor' },
      { id: 'b', name: 'B', type: 'required_field', severity: 'low', field: 'vendor' },
    ]);
    const v2 = assignRuleVersions(
      [
        { id: 'a', name: 'A', type: 'required_field', severity: 'high', field: 'vendor', version: 99 },
        { id: 'b', name: 'B', type: 'required_field', severity: 'medium', field: 'vendor' },
        { id: 'c', name: 'C', type: 'required_field', severity: 'low', field: 'vendor' },
      ],
      v1,
    );
    expect(v1.map((r) => r.version)).toEqual([1, 1]);
    expect(v2.map((r) => r.version)).toEqual([1, 2, 1]);
  });
});
