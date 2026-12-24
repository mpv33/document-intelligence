import { randomUUID } from 'node:crypto';
import { AI_AUDIT_TEMPLATES, deriveAiAuditOutcome, describePromptVersions } from 'ai-engine';
import type { AiAuditFindingReview, AiAuditRun, AiAuditTemplate } from 'shared-types';
import { HttpError, notFound } from '../../core/http-error';
import type { Caller } from '../../core/tenancy';
import type { AiService } from '../ai/ai.service';
import type { DocumentsService } from '../documents/documents.service';
import { requireExtractedDocument } from '../documents/require-document';
import type { AiAuditRunRepository } from './ai-audit.repository';

export class AiAuditService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly ai: AiService,
    private readonly runs: AiAuditRunRepository,
  ) {}

  templates(): AiAuditTemplate[] {
    return AI_AUDIT_TEMPLATES;
  }

  async run(
    documentId: string,
    input: { instructions?: string; templateId?: string },
    caller: Caller,
  ): Promise<AiAuditRun> {
    const template = input.templateId ? AI_AUDIT_TEMPLATES.find((item) => item.id === input.templateId) : undefined;
    if (input.templateId && !template) {
      throw new HttpError(400, 'UNKNOWN_TEMPLATE', `Unknown audit template "${input.templateId}".`, {
        templates: AI_AUDIT_TEMPLATES.map((item) => item.id),
      });
    }
    const instructions = input.instructions?.trim() || template?.instructions;
    if (!instructions) {
      throw new HttpError(400, 'INSTRUCTIONS_REQUIRED', 'Provide audit instructions or a templateId.');
    }

    const { record, result } = await requireExtractedDocument(this.documents, documentId, caller.orgId);
    const startedAt = Date.now();
    const output = await this.ai.aiAudit(result, instructions, caller.orgId);
    const last = output.executions.at(-1);
    const now = new Date().toISOString();

    return this.runs.create({
      id: `aud_${randomUUID()}`,
      documentId: record.id,
      orgId: record.orgId,
      createdBy: caller.userId,
      instructions,
      templateId: template?.id,
      checks: output.checks,
      findings: output.findings,
      outcome: output.outcome,
      summary: output.summary,
      provider: last?.provider ?? this.ai.info.provider,
      model: last?.model ?? this.ai.info.model,
      promptVersion: describePromptVersions(output.executions),
      contextTrimmed: output.contextTrimmed,
      durationMs: Date.now() - startedAt,
      createdAt: new Date(startedAt).toISOString(),
      updatedAt: now,
    });
  }

  async list(documentId: string, caller: Caller, limit = 20): Promise<AiAuditRun[]> {
    const record = await this.documents.get(documentId, caller.orgId);
    if (!record) throw notFound();
    return this.runs.listForDocument(record.id, limit);
  }

  async get(runId: string, caller: Caller): Promise<AiAuditRun> {
    const run = await this.runs.get(runId);
    if (!run || (caller.orgId && run.orgId !== caller.orgId)) throw notFound('Audit run not found.');
    return run;
  }

  /** Records a reviewer decision on one finding and recomputes the overall outcome. */
  async review(
    runId: string,
    findingId: string,
    decision: { status: AiAuditFindingReview['status']; note?: string },
    caller: Caller,
  ): Promise<AiAuditRun> {
    const run = await this.get(runId, caller);
    const finding = run.findings.find((item) => item.id === findingId);
    if (!finding) throw notFound('Finding not found.');

    const now = new Date().toISOString();
    const findings = run.findings.map((item) =>
      item.id === findingId
        ? {
            ...item,
            review: {
              status: decision.status,
              note: decision.note?.trim() || undefined,
              reviewedBy: caller.userId,
              reviewedAt: now,
            },
          }
        : item,
    );
    return this.runs.update({ ...run, findings, outcome: deriveAiAuditOutcome(findings), updatedAt: now });
  }
}
