import { describe, expect, it } from 'vitest';
import {
  auditConfigInputSchema,
  compareValues,
  evaluateAudit,
  isPresent,
  normalizeFieldValue,
  normalizeRunFields,
  toDateValue,
} from 'audit-engine';
import type { AuditConfig, AuditDateOrder, AuditFieldValue, AuditRule, NormalizedDocument } from 'shared-types';

const utc = (year: number, monthIndex: number, day: number) => Date.UTC(year, monthIndex, day);

const DOCUMENT = {
  id: 'doc_1',
  source: { filename: 'x.pdf', mimeType: 'application/pdf', sizeBytes: 1, checksum: 'sum' },
  status: 'completed',
  metadata: { pageCount: 1 },
  pages: [],
  text: '',
  tables: [],
  evidence: [],
  warnings: [],
  errors: [],
} as unknown as NormalizedDocument;

function config(rules: AuditRule[], dateOrder?: AuditDateOrder): AuditConfig {
  return {
    id: 'cfg_1',
    version: 1,
    name: 'Normalization test',
    extractionSchema: [{ name: 'invoiceDate', type: 'date' }],
    rules,
    thresholds: { failOnSeverity: 'high' },
    dateOrder,
  } as unknown as AuditConfig;
}

const provided = (value: unknown): AuditFieldValue => ({ value, source: 'provided', evidenceIds: [] });

describe('numeric date order', () => {
  it('reads day-first when dateOrder is dmy', () => {
    expect(toDateValue('03/04/2026', 'dmy')).toBe(utc(2026, 3, 3));
    expect(toDateValue('15/02/2026', 'dmy')).toBe(utc(2026, 1, 15));
  });

  it('reads month-first when dateOrder is mdy', () => {
    expect(toDateValue('03/04/2026', 'mdy')).toBe(utc(2026, 2, 4));
    expect(toDateValue('02/15/2026', 'mdy')).toBe(utc(2026, 1, 15));
  });

  it('auto uses the unambiguous part and falls back to day-first', () => {
    expect(toDateValue('15/02/2026')).toBe(utc(2026, 1, 15));
    expect(toDateValue('02/15/2026')).toBe(utc(2026, 1, 15));
    expect(toDateValue('03/04/2026', 'auto')).toBe(utc(2026, 3, 3));
  });

  it('rejects days that do not exist', () => {
    expect(toDateValue('31/02/2026', 'auto')).toBeUndefined();
    expect(toDateValue('2026-02-30')).toBeUndefined();
  });

  it('still reads named months and ISO dates regardless of order', () => {
    expect(toDateValue('15 Feb 2026', 'mdy')).toBe(utc(2026, 1, 15));
    expect(toDateValue('February 15, 2026', 'dmy')).toBe(utc(2026, 1, 15));
    expect(toDateValue('2026-02-15', 'mdy')).toBe(utc(2026, 1, 15));
  });

  it('applies dateOrder inside a date_range check', () => {
    const rule: AuditRule = { id: 'due', name: 'Date in March', type: 'date_range', severity: 'high', field: 'invoiceDate', notAfter: '2026-03-31' };
    const fields = { invoiceDate: provided('31/03/2026') };
    const dmy = evaluateAudit({ config: config([rule], 'dmy'), document: DOCUMENT, fields });
    expect(dmy.ruleResults[0]?.outcome).toBe('passed');
    const mdy = evaluateAudit({ config: config([rule], 'mdy'), document: DOCUMENT, fields });
    expect(mdy.ruleResults[0]?.outcome).toBe('failed');
  });
});

describe('placeholders and whitespace', () => {
  it('treats placeholder text as missing', () => {
    for (const value of ['N/A', ' none ', 'Not Specified', '-', '   ', '']) {
      expect(isPresent(value)).toBe(false);
    }
    expect(isPresent(['N/A'])).toBe(false);
    expect(isPresent(['N/A', 'React'])).toBe(true);
    expect(isPresent('Acme Corp')).toBe(true);
  });

  it('ignores extra internal whitespace and case when comparing text', () => {
    expect(compareValues('Acme   Corp', 'eq', ' acme corp ')).toBe(true);
    expect(compareValues('Acme Corp', 'neq', 'acme   corp')).toBe(false);
  });

  it('a placeholder fails a required-style check instead of passing as text', () => {
    const rule: AuditRule = { id: 'po', name: 'PO format', type: 'field_format', severity: 'high', field: 'poNumber', pattern: '^PO-\\d+$' };
    const result = evaluateAudit({ config: config([rule]), document: DOCUMENT, fields: { poNumber: provided('N/A') } });
    expect(result.ruleResults[0]?.outcome).toBe('skipped');
  });
});

describe('normalizeFieldValue', () => {
  it('turns money text into numbers', () => {
    expect(normalizeFieldValue('$4,500.00', 'number')).toBe(4500);
    expect(normalizeFieldValue('USD 120', 'number')).toBe(120);
  });

  it('turns dates into ISO dates using dateOrder', () => {
    expect(normalizeFieldValue('03/04/2026', 'date', 'dmy')).toBe('2026-04-03');
    expect(normalizeFieldValue('03/04/2026', 'date', 'mdy')).toBe('2026-03-04');
  });

  it('turns yes/no text into booleans', () => {
    expect(normalizeFieldValue('Yes', 'boolean')).toBe(true);
    expect(normalizeFieldValue(' no ', 'boolean')).toBe(false);
  });

  it('collapses whitespace in text and lists', () => {
    expect(normalizeFieldValue('  Jane   Doe ', 'string')).toBe('Jane Doe');
    expect(normalizeFieldValue(['React  ', ' N/A', 'Node'], 'string[]')).toEqual(['React', 'Node']);
  });

  it('returns null for missing values and undefined when the raw value cannot be read', () => {
    expect(normalizeFieldValue('N/A', 'string')).toBeNull();
    expect(normalizeFieldValue(undefined, 'date')).toBeNull();
    expect(normalizeFieldValue('about five', 'number')).toBeUndefined();
    expect(normalizeFieldValue('31/02/2026', 'date')).toBeUndefined();
  });
});

describe('normalizeRunFields', () => {
  it('adds a normalized form next to each raw value and keeps the raw value', () => {
    const result = normalizeRunFields(
      {
        total: provided('$1,200.50'),
        issued: provided('03/04/2026'),
        vendor: provided('N/A'),
        note: provided('kept'),
      },
      {
        extractionSchema: [
          { name: 'total', type: 'number' },
          { name: 'issued', type: 'date' },
          { name: 'vendor', type: 'string' },
          { name: 'note', type: 'string' },
        ],
        dateOrder: 'dmy',
      },
    );
    expect(result.total).toMatchObject({ value: '$1,200.50', normalized: 1200.5 });
    expect(result.issued).toMatchObject({ value: '03/04/2026', normalized: '2026-04-03' });
    expect(result.vendor).toMatchObject({ value: 'N/A', normalized: null });
    expect(result.note).toMatchObject({ value: 'kept', normalized: 'kept' });
  });
});

describe('config dateOrder', () => {
  it('accepts dmy, mdy and auto, and rejects other values', () => {
    const base = {
      name: 'x',
      extractionSchema: [{ name: 'a', type: 'date' }],
      rules: [{ id: 'r', name: 'R', type: 'completeness', severity: 'low', fields: ['a'], minRatio: 1 }],
    };
    for (const dateOrder of ['auto', 'dmy', 'mdy']) {
      expect(auditConfigInputSchema.safeParse({ ...base, dateOrder }).success).toBe(true);
    }
    expect(auditConfigInputSchema.safeParse({ ...base, dateOrder: 'ymd' }).success).toBe(false);
  });
});
