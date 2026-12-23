import { randomUUID } from 'node:crypto';
import type { EventSink } from '../../core/event-bus';
import {
  AUDIT_TEMPLATES,
  AuditReviewError,
  type AiRuleOutcome,
  type ReviewUpdate,
  applyReview,
  assignRuleVersions,
  evaluateAudit,
  gateRule,
  normalizeRunFields,
} from 'audit-engine';
import type {
  AuditConfig,
  AuditConfigInput,
  AuditFieldValue,
  AuditRun,
  AuditTemplate,
  NormalizedDocument,
} from 'shared-types';
import type { AiService } from '../ai/ai.service';
import type { DocumentsService } from '../documents/documents.service';
import { HttpError } from '../../core/http-error';
import { logger } from '../../core/logger';
import type { AuditConfigRepository, AuditRunQuery, AuditRunRepository, PageQuery } from './audit.repository';

export interface RunAuditRequest {
  documentId: string;
  configId: string;
  /** Defaults to the latest version. */
  configVersion?: number;
  /** Field values supplied by the caller; these are not re-extracted by AI. */
  fields?: Record<string, unknown>;
  /** Skip AI extraction and AI anomaly rules; only deterministic rules run. */
  skipAi?: boolean;
}

function errorInfo(error: unknown): { code: string; message: string } {
  if (error instanceof HttpError) return { code: error.code, message: error.message };
  return { code: 'AI_EXECUTION_FAILED', message: error instanceof Error ? error.message : 'AI execution failed.' };
}

export class AuditService {
  constructor(
    private readonly documents: DocumentsService,
    private readonly ai: AiService,
    private readonly configs: AuditConfigRepository,
    private readonly runs: AuditRunRepository,
    private readonly events?: EventSink,
  ) {}

  listTemplates(): AuditTemplate[] {
    return AUDIT_TEMPLATES;
  }

  listConfigs(query: PageQuery): Promise<{ items: AuditConfig[]; total: number }> {
    return this.configs.list(query);
  }

  async getConfig(id: string): Promise<AuditConfig> {
    const config = await this.configs.get(id);
    if (!config) throw new HttpError(404, 'AUDIT_CONFIG_NOT_FOUND', `Audit config ${id} was not found.`);
    return config;
  }

  async listConfigVersions(id: string): Promise<AuditConfig[]> {
    const versions = await this.configs.listVersions(id);
    if (versions.length === 0) throw new HttpError(404, 'AUDIT_CONFIG_NOT_FOUND', `Audit config ${id} was not found.`);
    return versions;
  }

  async getConfigVersion(id: string, version: number): Promise<AuditConfig> {
    const config = await this.configs.getVersion(id, version);
    if (!config) {
      throw new HttpError(404, 'AUDIT_CONFIG_VERSION_NOT_FOUND', `Version ${version} of audit config ${id} was not found.`);
    }
    return config;
  }

  async createConfig(input: AuditConfigInput): Promise<AuditConfig> {
    const now = new Date().toISOString();
    const config: AuditConfig = {
      ...input,
      id: `acfg_${randomUUID()}`,
      version: 1,
      rules: assignRuleVersions(input.rules),
      createdAt: now,
      updatedAt: now,
    };
    await this.configs.create(config);
    logger.info('audit_config_created', { configId: config.id, rules: config.rules.length });
    return config;
  }

  async updateConfig(id: string, input: AuditConfigInput, expectedVersion?: number): Promise<AuditConfig> {
    const current = await this.getConfig(id);
    if (expectedVersion !== undefined && expectedVersion !== current.version) {
      throw new HttpError(
        409,
        'AUDIT_CONFIG_VERSION_CONFLICT',
        `Audit config ${id} is at version ${current.version}, not ${expectedVersion}. Reload and retry.`,
      );
    }
    const next: AuditConfig = {
      ...input,
      id,
      version: current.version + 1,
      rules: assignRuleVersions(input.rules, current.rules),
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };
    if (!(await this.configs.update(next, current.version))) {
      throw new HttpError(409, 'AUDIT_CONFIG_VERSION_CONFLICT', `Audit config ${id} was changed concurrently. Reload and retry.`);
    }
    logger.info('audit_config_updated', { configId: id, version: next.version });
    return next;
  }

  async deleteConfig(id: string): Promise<void> {
    if (!(await this.configs.delete(id))) {
      throw new HttpError(404, 'AUDIT_CONFIG_NOT_FOUND', `Audit config ${id} was not found.`);
    }
    logger.info('audit_config_deleted', { configId: id });
  }

  listRuns(query: AuditRunQuery): Promise<{ items: AuditRun[]; total: number }> {
    return this.runs.list(query);
  }

  async getRun(id: string): Promise<AuditRun> {
    const run = await this.runs.get(id);
    if (!run) throw new HttpError(404, 'AUDIT_RUN_NOT_FOUND', `Audit run ${id} was not found.`);
    return run;
  }

  async runAudit(request: RunAuditRequest): Promise<AuditRun> {
    const startedAt = Date.now();
    const config = request.configVersion
      ? await this.getConfigVersion(request.configId, request.configVersion)
      : await this.getConfig(request.configId);
    const document = await this.requireNormalizedDocument(request.documentId);

    const fields: Record<string, AuditFieldValue> = {};
    const unavailableFields: Record<string, string> = {};
    const warnings: AuditRun['warnings'] = [];
    const aiExecutionIds: string[] = [];
    const schemaNames = new Set(config.extractionSchema.map((field) => field.name));

    for (const [name, value] of Object.entries(request.fields ?? {})) {
      if (!schemaNames.has(name)) {
        warnings.push({ code: 'UNKNOWN_FIELD_IGNORED', message: `Provided field "${name}" is not in the config's extractionSchema.` });
        continue;
      }
      fields[name] = { value, source: 'provided', evidenceIds: [] };
    }

    const toExtract = config.extractionSchema.filter((field) => !(field.name in fields));
    if (toExtract.length > 0 && request.skipAi) {
      for (const field of toExtract) unavailableFields[field.name] = 'AI extraction was skipped and no value was provided.';
      warnings.push({ code: 'EXTRACTION_SKIPPED', message: `${toExtract.length} field(s) were not extracted because AI was skipped.` });
    } else if (toExtract.length > 0) {
      try {
        const extraction = await this.ai.extract(request.documentId, toExtract);
        aiExecutionIds.push(extraction.execution.executionId);
        for (const field of toExtract) {
          const extracted = extraction.data.fields[field.name];
          if (!extracted) continue;
          fields[field.name] = {
            value: extracted.value,
            source: 'ai',
            evidenceIds: extracted.evidenceIds,
            confidence: extracted.confidence,
          };
        }
      } catch (error) {
        const info = errorInfo(error);
        for (const field of toExtract) unavailableFields[field.name] = `${info.code}: ${info.message}`;
        warnings.push({ code: 'EXTRACTION_FAILED', message: `AI field extraction failed. ${info.code}: ${info.message}` });
      }
    }

    const aiOutcomes: Record<string, AiRuleOutcome> = {};
    if (!request.skipAi) {
      const ctx = { document, fields, unavailableFields, dateOrder: config.dateOrder };
      for (const rule of config.rules) {
        if (rule.type !== 'ai_anomaly' || !gateRule(rule, ctx).run) continue;
        try {
          const analysis = await this.ai.analyze(request.documentId, { instructions: rule.instructions });
          aiExecutionIds.push(analysis.execution.executionId);
          aiOutcomes[rule.id] = { analysis: analysis.data };
        } catch (error) {
          aiOutcomes[rule.id] = { error: errorInfo(error) };
          logger.warn('audit_ai_check_failed', { ruleId: rule.id, documentId: request.documentId, ...errorInfo(error) });
        }
      }
    }

    const evaluation = evaluateAudit({ config, document, fields, unavailableFields, aiOutcomes });
    const now = new Date().toISOString();
    const run: AuditRun = {
      id: `arun_${randomUUID()}`,
      documentId: request.documentId,
      configId: config.id,
      configVersion: config.version,
      configSnapshot: config,
      fields: normalizeRunFields(fields, config),
      ...evaluation,
      warnings,
      aiExecutionIds,
      history: [{ at: now, type: 'run_created' }],
      durationMs: Date.now() - startedAt,
      createdAt: now,
      updatedAt: now,
    };
    await this.runs.create(run);
    this.events?.publish('audit.completed', {
      runId: run.id,
      documentId: run.documentId,
      configId: run.configId,
      outcome: run.summary.outcome,
    });
    logger.info('audit_run_completed', {
      runId: run.id,
      documentId: run.documentId,
      configId: run.configId,
      configVersion: run.configVersion,
      outcome: run.summary.outcome,
      findings: run.summary.findings.total,
      durationMs: run.durationMs,
    });
    return run;
  }

  async reviewFinding(runId: string, findingId: string, update: ReviewUpdate): Promise<AuditRun> {
    const run = await this.getRun(runId);
    let next: AuditRun;
    try {
      next = applyReview(run, findingId, update);
    } catch (error) {
      if (error instanceof AuditReviewError) throw new HttpError(404, error.code, error.message);
      throw error;
    }
    await this.runs.update(next);
    logger.info('audit_finding_reviewed', { runId, findingId, status: update.status, reviewer: update.reviewer });
    return next;
  }

  private async requireNormalizedDocument(documentId: string): Promise<NormalizedDocument> {
    const record = await this.documents.get(documentId);
    if (!record) throw new HttpError(404, 'DOCUMENT_NOT_FOUND', `Document ${documentId} was not found.`);
    if (!record.result) {
      throw new HttpError(409, 'RESULT_NOT_READY', `Document ${documentId} is currently ${record.status} and has no normalized result yet.`);
    }
    return record.result;
  }
}
