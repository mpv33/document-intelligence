import type { AgentRole, AgentToolCallTrace, ExtractionFieldSchema, NormalizedDocument } from 'shared-types';
import type { ToolRegistry } from './tools';

export interface AgentContext {
  documentId: string;
  state: Record<string, unknown>;
  tools: ToolRegistry;
  toolCalls: AgentToolCallTrace[];
  options: {
    auditConfigId?: string;
    extractionSchema?: ExtractionFieldSchema[];
  };
}

export interface AgentOutput {
  stateKey: string;
  data: Record<string, unknown>;
  handoffTo?: AgentRole;
}

export type SpecialistAgent = (ctx: AgentContext) => Promise<AgentOutput>;

const DEFAULT_EXTRACTION_SCHEMA: ExtractionFieldSchema[] = [
  { name: 'title', type: 'string', description: 'Document title or subject', required: true },
  { name: 'date', type: 'date', description: 'Primary document date' },
  { name: 'parties', type: 'string[]', description: 'Key people or organizations mentioned' },
];

export const SPECIALIST_AGENTS: Record<AgentRole, SpecialistAgent> = {
  /** Deterministic document inspection via get_document tool. */
  async document_understanding(ctx) {
    const doc = await ctx.tools.invoke<NormalizedDocument>('get_document', { documentId: ctx.documentId }, ctx.toolCalls);
    return {
      stateKey: 'understanding',
      data: {
        filename: doc.source.filename,
        mimeType: doc.source.mimeType,
        pageCount: doc.pages.length,
        tableCount: doc.tables.length,
        evidenceCount: doc.evidence.length,
        ocrUsed: doc.pages.some((p) => p.ocrApplied),
        textLength: doc.text.length,
      },
    };
  },

  /** AI-assisted document classification. */
  async classification(ctx) {
    const res = await ctx.tools.invoke<{ data: { label: string; confidence: number; reasoning: string } }>(
      'classify_document',
      { documentId: ctx.documentId },
      ctx.toolCalls,
    );
    return {
      stateKey: 'classification',
      data: {
        label: res.data.label,
        confidence: res.data.confidence,
        reasoning: res.data.reasoning,
      },
    };
  },

  /** AI-assisted structured field extraction. */
  async extraction(ctx) {
    const schema = ctx.options.extractionSchema?.length ? ctx.options.extractionSchema : DEFAULT_EXTRACTION_SCHEMA;
    const res = await ctx.tools.invoke<{
      data: {
        fields: Record<string, { value: unknown; confidence: number; evidenceIds: string[] }>;
        missingRequired: string[];
      };
    }>('extract_fields', { documentId: ctx.documentId, schema }, ctx.toolCalls);

    return {
      stateKey: 'extraction',
      data: {
        fields: res.data.fields,
        missingRequired: res.data.missingRequired,
        extractedCount: Object.keys(res.data.fields).length,
      },
    };
  },

  /** Deterministic completeness check over extracted fields. */
  async completeness(ctx) {
    const extraction = (ctx.state.extraction ?? {}) as {
      fields?: Record<string, { value: unknown }>;
      missingRequired?: string[];
    };
    const fields = extraction.fields ?? {};
    const total = Object.keys(fields).length;
    const populated = Object.values(fields).filter(
      (f) => f.value !== null && f.value !== undefined && String(f.value).trim() !== '',
    ).length;
    const missingRequired = extraction.missingRequired ?? [];
    const ratio = total === 0 ? 0 : Math.round((populated / total) * 100) / 100;
    const complete = missingRequired.length === 0 && ratio >= 0.5;

    return {
      stateKey: 'completeness',
      data: { total, populated, ratio, missingRequired, complete },
      handoffTo: complete ? undefined : 'audit_findings',
    };
  },

  /** Deterministic consistency check across extracted fields and document metadata. */
  async consistency(ctx) {
    const extraction = (ctx.state.extraction ?? {}) as {
      fields?: Record<string, { value: unknown }>;
    };
    const understanding = (ctx.state.understanding ?? {}) as { pageCount?: number; textLength?: number };
    const issues: string[] = [];

    if ((understanding.textLength ?? 0) === 0) {
      issues.push('Document contains no extracted text.');
    }
    const fields = extraction.fields ?? {};
    for (const [name, entry] of Object.entries(fields)) {
      if (typeof entry.value === 'number' && !Number.isFinite(entry.value)) {
        issues.push(`Field "${name}" has a non-finite numeric value.`);
      }
    }

    return {
      stateKey: 'consistency',
      data: {
        consistent: issues.length === 0,
        issueCount: issues.length,
        issues,
      },
    };
  },

  /** AI-assisted anomaly and risk analysis. */
  async anomaly(ctx) {
    const res = await ctx.tools.invoke<{
      data: {
        overview: string;
        findings: Array<{ title: string; severity: string; detail: string; evidenceIds: string[] }>;
      };
    }>('analyze_document', { documentId: ctx.documentId }, ctx.toolCalls);

    const highSeverityCount = res.data.findings.filter(
      (f) => f.severity === 'high' || f.severity === 'critical',
    ).length;

    return {
      stateKey: 'anomaly',
      data: {
        overview: res.data.overview,
        findingCount: res.data.findings.length,
        highSeverityCount,
        hasHighSeverity: highSeverityCount > 0,
        findings: res.data.findings,
      },
    };
  },

  /** Synthesizes final audit findings (optionally running a saved audit config via tool). */
  async audit_findings(ctx) {
    let auditSummary: Record<string, unknown> | undefined;
    if (ctx.options.auditConfigId && ctx.tools.has('run_audit')) {
      const run = await ctx.tools.invoke<{ id: string; summary: Record<string, unknown> }>(
        'run_audit',
        { documentId: ctx.documentId, configId: ctx.options.auditConfigId },
        ctx.toolCalls,
      );
      auditSummary = { runId: run.id, ...run.summary };
    }

    const completeness = ctx.state.completeness as { complete?: boolean; ratio?: number } | undefined;
    const consistency = ctx.state.consistency as { consistent?: boolean; issueCount?: number } | undefined;
    const anomaly = ctx.state.anomaly as { findingCount?: number; highSeverityCount?: number } | undefined;

    const recommendation =
      (anomaly?.highSeverityCount ?? 0) > 0 || completeness?.complete === false || consistency?.consistent === false
        ? 'review_required'
        : 'ready';

    return {
      stateKey: 'auditFindings',
      data: {
        recommendation,
        completenessRatio: completeness?.ratio,
        consistencyIssues: consistency?.issueCount ?? 0,
        anomalyCount: anomaly?.findingCount ?? 0,
        highSeverityAnomalies: anomaly?.highSeverityCount ?? 0,
        ...(auditSummary ? { audit: auditSummary } : {}),
      },
    };
  },
};
