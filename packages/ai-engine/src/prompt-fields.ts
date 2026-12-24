import type { PromptField, PromptFieldType, PromptFieldValue } from 'shared-types';

export const MAX_PROMPT_FIELDS = 30;

export function toFieldName(raw: string): string {
  const words = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .slice(0, 6);
  if (words.length === 0) return 'field';
  const name = words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      return idx === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
  return /^[0-9]/.test(name) ? `field${name}` : name;
}

/** Gives every field a unique camelCase name and caps the list. */
export function normalizePromptFields(fields: Array<{ name: string; type: PromptFieldType; description: string }>): PromptField[] {
  const seen = new Map<string, number>();
  const result: PromptField[] = [];
  for (const field of fields.slice(0, MAX_PROMPT_FIELDS)) {
    const base = toFieldName(field.name);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    result.push({
      name: count === 1 ? base : `${base}${count}`,
      type: field.type,
      description: field.description.trim() || `The ${base} value from the document.`,
    });
  }
  return result;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const text = String(raw).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const negative = /^\s*\(.*\)\s*$/.test(raw) || /^\s*-/.test(raw);
  const match = raw.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

const NOT_FOUND_REASON = 'Not found in the extracted document.';

function normalizeConfidence(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;
}

/** Coerces a model-returned value to the field type; values that don't fit become null with a reason. */
export function coerceFieldValue(
  type: PromptFieldType,
  raw: { value?: unknown; confidence?: number; evidenceIds: string[]; reason?: string } | undefined,
): PromptFieldValue {
  if (!raw || raw.value === null || raw.value === undefined || raw.value === '') {
    return { value: null, evidenceIds: [], reason: raw?.reason?.trim() || NOT_FOUND_REASON };
  }
  const { value, evidenceIds } = raw;
  const confidence = normalizeConfidence(raw.confidence);
  const ok = (coerced: PromptFieldValue['value']): PromptFieldValue =>
    confidence !== undefined ? { value: coerced, confidence, evidenceIds } : { value: coerced, evidenceIds };
  const invalid = (what: string): PromptFieldValue => ({
    value: null,
    evidenceIds,
    reason: `The value found could not be read as ${what}.`,
  });

  switch (type) {
    case 'number': {
      const num = toNumber(value);
      return num === null ? invalid('a number') : ok(num);
    }
    case 'date': {
      const date = toIsoDate(value);
      return date === null ? invalid('a date') : ok(date);
    }
    case 'boolean': {
      if (typeof value === 'boolean') return ok(value);
      const text = String(value).trim().toLowerCase();
      if (['true', 'yes', 'y'].includes(text)) return ok(true);
      if (['false', 'no', 'n'].includes(text)) return ok(false);
      return invalid('yes or no');
    }
    case 'string[]': {
      const items = Array.isArray(value) ? value.map((item) => String(item)) : String(value).split(/[;,\n]/);
      const cleaned = items.map((item) => item.trim()).filter(Boolean);
      return cleaned.length === 0 ? { value: null, evidenceIds, reason: NOT_FOUND_REASON } : ok(cleaned);
    }
    default: {
      const text = (typeof value === 'object' ? JSON.stringify(value) : String(value)).trim();
      return text ? ok(text) : { value: null, evidenceIds, reason: NOT_FOUND_REASON };
    }
  }
}
