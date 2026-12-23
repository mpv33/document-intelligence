import type {
  AiAnomalyRule,
  AnalysisResult,
  AuditConfig,
  AuditFieldValue,
  AuditFinding,
  AuditRule,
  AuditRuleResult,
  AuditSummary,
  NormalizedDocument,
} from 'shared-types';
import { filterEvidenceIds } from 'evidence-engine';
import { type AuditContext, evaluateCondition } from './rules/fields';
import { evaluateDeterministicRule } from './rules/evaluators';
import { meetsSeverity, summarizeAudit } from './review/summary';

export interface AiRuleOutcome {
  analysis?: AnalysisResult;
  error?: { code: string; message: string };
}

export interface AuditEvaluationInput {
  config: AuditConfig;
  document: NormalizedDocument;
  fields: Record<string, AuditFieldValue>;
  unavailableFields?: Record<string, string>;
  /** Pre-computed AI results keyed by rule ID. AI rules without an entry are skipped. */
  aiOutcomes?: Record<string, AiRuleOutcome>;
}

export interface AuditEvaluation {
  ruleResults: AuditRuleResult[];
  findings: AuditFinding[];
  summary: AuditSummary;
}

export type RuleGate = { run: true } | { run: false; outcome: 'skipped' | 'error'; message: string };

/** Decides whether a rule runs: disabled rules and unmet `when` conditions are skipped. */
export function gateRule(rule: AuditRule, ctx: AuditContext): RuleGate {
  if (rule.enabled === false) return { run: false, outcome: 'skipped', message: 'Rule is disabled.' };
  if (!rule.when) return { run: true };
  const condition = evaluateCondition(ctx, rule.when);
  if (condition.unavailable) {
    return {
      run: false,
      outcome: 'error',
      message: `Condition field "${rule.when.field}" could not be extracted: ${condition.unavailable}`,
    };
  }
  if (!condition.met) {
    return { run: false, outcome: 'skipped', message: `Condition not met: ${condition.description}.` };
  }
  return { run: true };
}

function evaluateAiRule(
  rule: AiAnomalyRule,
  outcome: AiRuleOutcome | undefined,
  allowedEvidence: Set<string>,
): { result: Omit<AuditRuleResult, 'ruleId' | 'ruleVersion' | 'ruleType' | 'source' | 'findingIds'>; findings: AuditFinding[] } {
  if (!outcome) return { result: { outcome: 'skipped', message: 'AI checks were skipped for this run.' }, findings: [] };
  if (outcome.error || !outcome.analysis) {
    const message = outcome.error ? `${outcome.error.code}: ${outcome.error.message}` : 'No AI analysis returned.';
    return { result: { outcome: 'error', message: `AI analysis failed. ${message}` }, findings: [] };
  }

  const minSeverity = rule.minSeverity ?? 'low';
  const findings: AuditFinding[] = outcome.analysis.findings
    .filter((finding) => meetsSeverity(finding.severity, minSeverity))
    .map((finding, index) => ({
      id: `fnd_${rule.id}_${index + 1}`,
      ruleId: rule.id,
      ruleVersion: rule.version ?? 1,
      ruleType: rule.type,
      source: 'ai',
      severity: finding.severity,
      title: finding.title,
      explanation: finding.detail,
      fields: [],
      evidenceIds: filterEvidenceIds(finding.evidenceIds, allowedEvidence),
      aiKind: finding.kind,
      review: { status: 'open' },
    }));

  const ignored = outcome.analysis.findings.length - findings.length;
  const message = findings.length
    ? `AI reported ${findings.length} finding(s) at or above ${minSeverity}.`
    : 'AI reported no findings at or above the minimum severity.';
  return {
    result: { outcome: findings.length ? 'failed' : 'passed', message: ignored ? `${message} ${ignored} lower-severity ignored.` : message },
    findings,
  };
}

/**
 * Evaluates every rule in config order. Pure: the same input always yields the same output,
 * which is what makes deterministic checks reproducible.
 */
export function evaluateAudit(input: AuditEvaluationInput): AuditEvaluation {
  const ctx: AuditContext = {
    document: input.document,
    fields: input.fields,
    unavailableFields: input.unavailableFields ?? {},
    dateOrder: input.config.dateOrder,
  };
  const allowedEvidence = new Set(input.document.evidence.map((item) => item.id));
  const ruleResults: AuditRuleResult[] = [];
  const findings: AuditFinding[] = [];

  for (const rule of input.config.rules) {
    const base = {
      ruleId: rule.id,
      ruleVersion: rule.version ?? 1,
      ruleType: rule.type,
      source: rule.type === 'ai_anomaly' ? ('ai' as const) : ('rule' as const),
    };

    const gate = gateRule(rule, ctx);
    if (!gate.run) {
      ruleResults.push({ ...base, outcome: gate.outcome, message: gate.message, findingIds: [] });
      continue;
    }

    if (rule.type === 'ai_anomaly') {
      const ai = evaluateAiRule(rule, input.aiOutcomes?.[rule.id], allowedEvidence);
      findings.push(...ai.findings);
      ruleResults.push({ ...base, ...ai.result, findingIds: ai.findings.map((finding) => finding.id) });
      continue;
    }

    let evaluation;
    try {
      evaluation = evaluateDeterministicRule(rule, ctx);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Rule evaluation failed.';
      ruleResults.push({ ...base, outcome: 'error', message, findingIds: [] });
      continue;
    }

    const findingIds: string[] = [];
    if (evaluation.finding) {
      const finding: AuditFinding = {
        id: `fnd_${rule.id}`,
        ruleId: rule.id,
        ruleVersion: base.ruleVersion,
        ruleType: rule.type,
        source: 'rule',
        severity: rule.severity,
        title: rule.name,
        explanation: evaluation.finding.explanation,
        fields: evaluation.finding.fields,
        evidenceIds: filterEvidenceIds(evaluation.finding.evidenceIds, allowedEvidence),
        review: { status: 'open' },
      };
      findings.push(finding);
      findingIds.push(finding.id);
    }
    ruleResults.push({ ...base, outcome: evaluation.outcome, message: evaluation.message, findingIds });
  }

  return {
    ruleResults,
    findings,
    summary: summarizeAudit(ruleResults, findings, input.config.thresholds, input.fields),
  };
}
