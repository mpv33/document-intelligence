import type {
  AuditComparisonOperator,
  AuditCondition,
  AuditDateOrder,
  AuditFieldValue,
  NormalizedDocument,
} from 'shared-types';

/** Document facts every rule can reference without AI extraction. */
export const BUILTIN_FIELDS = [
  '$pageCount',
  '$tableCount',
  '$sizeBytes',
  '$filename',
  '$mimeType',
  '$title',
  '$status',
  '$textLength',
  '$warningCount',
  '$errorCount',
  '$ocrPageCount',
] as const;

export function isBuiltinField(name: string): boolean {
  return (BUILTIN_FIELDS as readonly string[]).includes(name);
}

export interface AuditContext {
  document: NormalizedDocument;
  fields: Record<string, AuditFieldValue>;
  /** Fields whose extraction failed, mapped to the reason. Rules that need them report `error`. */
  unavailableFields: Record<string, string>;
  /** How numeric dates are read. Defaults to `auto`. */
  dateOrder?: AuditDateOrder;
}

export interface ResolvedField {
  name: string;
  value: unknown;
  evidenceIds: string[];
  unavailable?: string;
}

function builtinValue(document: NormalizedDocument, name: string): unknown {
  switch (name) {
    case '$pageCount':
      return document.metadata.pageCount;
    case '$tableCount':
      return document.tables.length;
    case '$sizeBytes':
      return document.source.sizeBytes;
    case '$filename':
      return document.source.filename;
    case '$mimeType':
      return document.source.mimeType;
    case '$title':
      return document.metadata.title;
    case '$status':
      return document.status;
    case '$textLength':
      return document.text.length;
    case '$warningCount':
      return document.warnings.length;
    case '$errorCount':
      return document.errors.length;
    case '$ocrPageCount':
      return document.pages.filter((page) => page.ocrApplied).length;
    default:
      return undefined;
  }
}

export function resolveField(ctx: AuditContext, name: string): ResolvedField {
  if (name.startsWith('$')) {
    return { name, value: builtinValue(ctx.document, name), evidenceIds: [] };
  }
  const reason = ctx.unavailableFields[name];
  if (reason) {
    return { name, value: undefined, evidenceIds: [], unavailable: reason };
  }
  const field = ctx.fields[name];
  return { name, value: field?.value, evidenceIds: field?.evidenceIds ?? [] };
}

/** Trims text and collapses runs of whitespace. Keeps case. */
export function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Values that mean "no value" when an AI or a user writes them into a field. Compared case-insensitively. */
const PLACEHOLDER_TEXT = new Set([
  'n/a',
  'na',
  'none',
  'null',
  'nil',
  'nothing',
  '-',
  '--',
  '—',
  'unknown',
  'not specified',
  'not found',
  'not available',
  'not applicable',
  'not mentioned',
  'tbd',
]);

export function isPlaceholder(value: string): boolean {
  return PLACEHOLDER_TEXT.has(collapseSpaces(value).toLowerCase());
}

export function isPresent(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return collapseSpaces(value).length > 0 && !isPlaceholder(value);
  if (Array.isArray(value)) return value.some((item) => isPresent(item));
  if (typeof value === 'number') return Number.isFinite(value);
  return true;
}

/** Accepts numbers and numeric strings such as "$4,500.00", "INR 1,00,000", or "USD 120". */
export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const cleaned = value
    .replace(/[,\s]/g, '')
    .replace(/^[^\d.-]+/, '')
    .replace(/[^\d.]+$/, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
  return Number(cleaned);
}

const NAMED_MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
/** "February 15, 2026" or "15 Feb 2026". Numeric dates are handled separately because their order matters. */
const NAMED_DATE = new RegExp(`^(?:${NAMED_MONTH}\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\s+${NAMED_MONTH},?\\s+\\d{4})$`, 'i');
/** "15/02/2026", "02-15-2026", "15.02.2026". */
const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/** UTC midnight for a calendar day, or undefined if the day does not exist (e.g. 31 February). */
function utcDay(year: number, monthIndex: number, day: number): number | undefined {
  const time = Date.UTC(year, monthIndex, day);
  const date = new Date(time);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== monthIndex || date.getUTCDate() !== day) return undefined;
  return time;
}

/**
 * Calendar date as a UTC epoch (ms at midnight), so comparisons ignore time zones.
 * Numeric dates follow `order`; with `auto`, an unambiguous value decides and otherwise day-first is used.
 */
export function toDateValue(value: unknown, order: AuditDateOrder = 'auto'): number | undefined {
  if (typeof value !== 'string') return undefined;
  const text = collapseSpaces(value);

  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return utcDay(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));

  const numeric = text.match(NUMERIC_DATE);
  if (numeric) {
    const first = Number(numeric[1]);
    const second = Number(numeric[2]);
    const dayFirst = order === 'dmy' || (order === 'auto' && second <= 12);
    const [day, month] = dayFirst ? [first, second] : [second, first];
    return utcDay(Number(numeric[3]), month - 1, day);
  }

  if (!NAMED_DATE.test(text)) return undefined;
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) return undefined;
  const local = new Date(parsed);
  return Date.UTC(local.getFullYear(), local.getMonth(), local.getDate());
}

type Comparable =
  | { kind: 'number'; value: number }
  | { kind: 'date'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean };

function toComparable(value: unknown, order: AuditDateOrder): Comparable | undefined {
  if (typeof value === 'boolean') return { kind: 'boolean', value };
  const number = toNumber(value);
  if (number !== undefined) return { kind: 'number', value: number };
  const date = toDateValue(value, order);
  if (date !== undefined) return { kind: 'date', value: date };
  if (typeof value === 'string') return { kind: 'string', value: collapseSpaces(value).toLowerCase() };
  return undefined;
}

/**
 * Compares two values. Numbers and dates support every operator; strings and booleans only
 * `eq`/`neq`. Strings ignore case and extra whitespace. `tolerance` widens numeric eq/neq/lte/gte.
 * Returns undefined when the values cannot be compared.
 */
export function compareValues(
  left: unknown,
  operator: AuditComparisonOperator,
  right: unknown,
  tolerance = 0,
  dateOrder: AuditDateOrder = 'auto',
): boolean | undefined {
  const a = toComparable(left, dateOrder);
  const b = toComparable(right, dateOrder);
  if (!a || !b || a.kind !== b.kind) return undefined;

  if (a.kind === 'string' || a.kind === 'boolean') {
    if (operator === 'eq') return a.value === b.value;
    if (operator === 'neq') return a.value !== b.value;
    return undefined;
  }

  const l = a.value as number;
  const r = b.value as number;
  const slack = a.kind === 'number' ? tolerance : 0;
  switch (operator) {
    case 'eq':
      return Math.abs(l - r) <= slack;
    case 'neq':
      return Math.abs(l - r) > slack;
    case 'lt':
      return l < r;
    case 'lte':
      return l <= r + slack;
    case 'gt':
      return l > r;
    case 'gte':
      return l >= r - slack;
  }
}

export const OPERATOR_TEXT: Record<AuditCondition['operator'], string> = {
  eq: 'equal to',
  neq: 'not equal to',
  lt: 'less than',
  lte: 'at most',
  gt: 'greater than',
  gte: 'at least',
  exists: 'present',
  not_exists: 'absent',
};

export function formatValue(value: unknown): string {
  if (value === undefined || value === null) return 'empty';
  if (typeof value === 'string') return `"${value.length > 60 ? `${value.slice(0, 57)}...` : value}"`;
  if (Array.isArray(value)) return `[${value.length} items]`;
  return String(value);
}

export function evaluateCondition(
  ctx: AuditContext,
  condition: AuditCondition,
): { met: boolean; unavailable?: string; description: string } {
  const field = resolveField(ctx, condition.field);
  const description =
    condition.operator === 'exists' || condition.operator === 'not_exists'
      ? `${condition.field} is ${OPERATOR_TEXT[condition.operator]}`
      : `${condition.field} is ${OPERATOR_TEXT[condition.operator]} ${formatValue(condition.value)}`;

  if (field.unavailable) return { met: false, unavailable: field.unavailable, description };
  if (condition.operator === 'exists') return { met: isPresent(field.value), description };
  if (condition.operator === 'not_exists') return { met: !isPresent(field.value), description };
  return { met: compareValues(field.value, condition.operator, condition.value, 0, ctx.dateOrder) === true, description };
}
