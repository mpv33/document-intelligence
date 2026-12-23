import type { AuditConfigInput, AuditDateOrder, AuditFieldValue, ExtractionFieldType } from 'shared-types';
import { collapseSpaces, isPresent, toDateValue, toNumber } from './fields';

export type NormalizedValue = NonNullable<AuditFieldValue['normalized']>;

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1']);
const FALSE_WORDS = new Set(['false', 'no', 'n', '0']);

/**
 * Canonical form of a raw value for its schema type.
 * - `null`: the value is missing or a placeholder ("N/A", "none", blank).
 * - `undefined`: the value is present but cannot be read as its type. The raw value is kept.
 */
export function normalizeFieldValue(
  value: unknown,
  type: ExtractionFieldType,
  dateOrder: AuditDateOrder = 'auto',
): NormalizedValue | undefined | null {
  if (!isPresent(value)) return null;

  switch (type) {
    case 'number':
      return toNumber(value);
    case 'date': {
      const time = toDateValue(value, dateOrder);
      return time === undefined ? undefined : new Date(time).toISOString().slice(0, 10);
    }
    case 'boolean': {
      if (typeof value === 'boolean') return value;
      const word = collapseSpaces(String(value)).toLowerCase();
      if (TRUE_WORDS.has(word)) return true;
      if (FALSE_WORDS.has(word)) return false;
      return undefined;
    }
    case 'string[]': {
      const items = (Array.isArray(value) ? value : [value])
        .filter((item) => isPresent(item))
        .map((item) => collapseSpaces(String(item)));
      return items.length > 0 ? items : null;
    }
    default:
      return collapseSpaces(String(value));
  }
}

/**
 * Adds a `normalized` form to every extracted field of a run, so the report can show
 * the raw value next to the value the checks actually used.
 */
export function normalizeRunFields(
  fields: Record<string, AuditFieldValue>,
  config: Pick<AuditConfigInput, 'extractionSchema' | 'dateOrder'>,
): Record<string, AuditFieldValue> {
  const types = new Map(config.extractionSchema.map((field) => [field.name, field.type]));
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => {
      const type = types.get(name) ?? 'string';
      const normalized = normalizeFieldValue(field.value, type, config.dateOrder);
      return [name, normalized === undefined ? field : { ...field, normalized }];
    }),
  );
}
