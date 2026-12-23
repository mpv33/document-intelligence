import type { AuditRule } from 'shared-types';

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function definition(rule: AuditRule): string {
  const { version: _version, ...rest } = rule;
  return stableStringify(rest);
}

/**
 * Assigns rule versions by comparing each rule with the rule of the same ID in the previous
 * config version: new rules start at 1, changed rules are bumped, unchanged rules keep theirs.
 */
export function assignRuleVersions(next: AuditRule[], previous: AuditRule[] = []): AuditRule[] {
  const previousById = new Map(previous.map((rule) => [rule.id, rule]));
  return next.map((rule) => {
    const prior = previousById.get(rule.id);
    const { version: _ignored, ...rest } = rule;
    if (!prior) return { ...rest, version: 1 } as AuditRule;
    const priorVersion = prior.version ?? 1;
    const changed = definition(rule) !== definition(prior);
    return { ...rest, version: changed ? priorVersion + 1 : priorVersion } as AuditRule;
  });
}
