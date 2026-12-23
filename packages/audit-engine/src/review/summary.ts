import type {
  AuditFieldValue,
  AuditFinding,
  AuditReviewStatus,
  AuditRuleOutcome,
  AuditRuleResult,
  AuditSeverity,
  AuditSummary,
  AuditThresholds,
} from 'shared-types';

export const SEVERITIES: AuditSeverity[] = ['info', 'low', 'medium', 'high', 'critical'];

const SEVERITY_RANK: Record<AuditSeverity, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };

export function meetsSeverity(severity: AuditSeverity, minimum: AuditSeverity): boolean {
  return SEVERITY_RANK[severity] >= SEVERITY_RANK[minimum];
}

/** Open and confirmed findings count toward the outcome; dismissed and resolved ones do not. */
export function isActiveFinding(finding: AuditFinding): boolean {
  return finding.review.status === 'open' || finding.review.status === 'confirmed';
}

function computeAiConfidence(fields?: Record<string, AuditFieldValue>): number | undefined {
  if (!fields) return undefined;
  const scores = Object.values(fields)
    .map((f) => f.confidence)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
  if (scores.length === 0) return undefined;
  const avg = scores.reduce((sum, c) => sum + c, 0) / scores.length;
  return Math.round(avg * 100) / 100;
}

export function summarizeAudit(
  ruleResults: AuditRuleResult[],
  findings: AuditFinding[],
  thresholds: AuditThresholds,
  fields?: Record<string, AuditFieldValue>,
): AuditSummary {
  const rules: Record<AuditRuleOutcome, number> = { passed: 0, failed: 0, skipped: 0, error: 0 };
  for (const result of ruleResults) rules[result.outcome] += 1;

  const bySeverity = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<AuditSeverity, number>;
  const byReviewStatus: Record<AuditReviewStatus, number> = { open: 0, confirmed: 0, dismissed: 0, resolved: 0 };
  const bySource = { rule: 0, ai: 0 };
  for (const finding of findings) {
    bySeverity[finding.severity] += 1;
    byReviewStatus[finding.review.status] += 1;
    bySource[finding.source] += 1;
  }

  const active = findings.filter(isActiveFinding);
  const outcome = active.some((finding) => meetsSeverity(finding.severity, thresholds.failOnSeverity))
    ? 'failed'
    : rules.error > 0
      ? 'incomplete'
      : active.length > 0
        ? 'passed_with_findings'
        : 'passed';

  const aiConfidence = computeAiConfidence(fields);

  return {
    outcome,
    reviewState: findings.length === 0 ? 'not_required' : byReviewStatus.open > 0 ? 'pending' : 'reviewed',
    ...(aiConfidence !== undefined ? { aiConfidence } : {}),
    rules: { total: ruleResults.length, ...rules },
    findings: { total: findings.length, active: active.length, bySeverity, bySource, byReviewStatus },
  };
}
