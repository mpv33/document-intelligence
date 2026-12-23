import { randomUUID } from 'crypto';
import {
  AgentWorkflowRunner,
  BUILTIN_WORKFLOWS,
  getBuiltinWorkflow,
  ToolRegistry,
} from 'agent-engine';
import type {
  AgentWorkflowDefinition,
  AgentWorkflowRun,
  ApproveAgentRunRequest,
  ExtractionFieldSchema,
  StartAgentRunRequest,
} from 'shared-types';
import type { AiService } from '../ai/ai.service';
import type { AuditService } from '../audit/audit.service';
import type { DocumentsService } from '../documents/documents.service';
import { HttpError } from '../../core/http-error';
import type { EventSink } from '../../core/event-bus';
import type { AgentRunRepository } from './agent.repository';

export class AgentService {
  private readonly runner = new AgentWorkflowRunner();
  private readonly cancelled = new Set<string>();

  constructor(
    private readonly runs: AgentRunRepository,
    private readonly documents: DocumentsService,
    private readonly ai: AiService,
    private readonly audit?: AuditService,
    private readonly events?: EventSink,
  ) {}

  /** Publishes the lifecycle events a run should trigger. Terminal and approval states only. */
  private emitRunEvent(run: AgentWorkflowRun): void {
    const base = { runId: run.id, documentId: run.documentId, workflowId: run.workflowId };
    if (run.status === 'waiting_approval') this.events?.publish('agent.run.waiting_approval', base);
    else if (run.status === 'completed') this.events?.publish('agent.run.completed', base);
    else if (run.status === 'failed') this.events?.publish('agent.run.failed', base);
  }

  listWorkflows(): AgentWorkflowDefinition[] {
    return BUILTIN_WORKFLOWS;
  }

  private async loadNormalizedDocument(documentId: string) {
    const record = await this.documents.get(documentId);
    if (!record) {
      throw new HttpError(404, 'DOCUMENT_NOT_FOUND', `Document "${documentId}" was not found.`);
    }
    if (!record.result) {
      throw new HttpError(409, 'DOCUMENT_NOT_READY', `Document "${documentId}" has not finished processing yet.`);
    }
    return record.result;
  }

  private buildTools(): ToolRegistry {
    const registry = new ToolRegistry();

    registry.register({
      name: 'get_document',
      description: 'Fetch the canonical normalized document by ID.',
      deterministic: true,
      handler: async (input) => {
        const documentId = String(input.documentId ?? '');
        return this.loadNormalizedDocument(documentId);
      },
    });

    registry.register({
      name: 'classify_document',
      description: 'Classify a normalized document using the AI engine.',
      deterministic: false,
      handler: async (input) => {
        const documentId = String(input.documentId ?? '');
        return this.ai.classify(documentId);
      },
    });

    registry.register({
      name: 'extract_fields',
      description: 'Extract structured fields from a normalized document using the AI engine.',
      deterministic: false,
      handler: async (input) => {
        const documentId = String(input.documentId ?? '');
        const schema = (input.schema as ExtractionFieldSchema[]) ?? [];
        return this.ai.extract(documentId, schema);
      },
    });

    registry.register({
      name: 'analyze_document',
      description: 'Analyze a normalized document for risks and anomalies using the AI engine.',
      deterministic: false,
      handler: async (input) => {
        const documentId = String(input.documentId ?? '');
        return this.ai.analyze(documentId);
      },
    });

    if (this.audit) {
      const auditService = this.audit;
      registry.register({
        name: 'run_audit',
        description: 'Execute a saved deterministic + AI audit configuration on a document.',
        deterministic: true,
        handler: async (input) => {
          const documentId = String(input.documentId ?? '');
          const configId = String(input.configId ?? '');
          return auditService.runAudit({ documentId, configId });
        },
      });
    }

    return registry;
  }

  async startRun(request: StartAgentRunRequest): Promise<AgentWorkflowRun> {
    const workflow = getBuiltinWorkflow(request.workflowId);
    if (!workflow) {
      throw new HttpError(404, 'WORKFLOW_NOT_FOUND', `Workflow "${request.workflowId}" was not found.`);
    }

    // Verify document exists and is processed before starting.
    await this.loadNormalizedDocument(request.documentId);

    const runId = `agrun_${randomUUID()}`;
    const run = await this.runner.start({
      runId,
      documentId: request.documentId,
      workflow,
      tools: this.buildTools(),
      auditConfigId: request.auditConfigId,
      extractionSchema: request.extractionSchema,
      isCancelled: () => this.cancelled.has(runId),
    });

    await this.runs.create(run);
    this.cancelled.delete(runId);
    this.emitRunEvent(run);
    return run;
  }

  async getRun(runId: string): Promise<AgentWorkflowRun> {
    const run = await this.runs.findById(runId);
    if (!run) {
      throw new HttpError(404, 'AGENT_RUN_NOT_FOUND', `Agent run "${runId}" was not found.`);
    }
    return run;
  }

  async listRuns(documentId?: string): Promise<AgentWorkflowRun[]> {
    return this.runs.list(documentId);
  }

  async approveRun(runId: string, request: ApproveAgentRunRequest): Promise<AgentWorkflowRun> {
    const existing = await this.getRun(runId);
    if (existing.status !== 'waiting_approval') {
      throw new HttpError(409, 'AGENT_RUN_NOT_WAITING', `Agent run "${runId}" is not waiting for approval (status: ${existing.status}).`);
    }

    const workflow = getBuiltinWorkflow(existing.workflowId);
    if (!workflow) {
      throw new HttpError(404, 'WORKFLOW_NOT_FOUND', `Workflow "${existing.workflowId}" was not found.`);
    }

    const updated = await this.runner.resume(
      existing,
      {
        decision: request.approved ? 'approved' : 'rejected',
        reviewer: request.reviewer,
        note: request.note,
        decidedAt: new Date().toISOString(),
      },
      {
        workflow,
        tools: this.buildTools(),
        isCancelled: () => this.cancelled.has(runId),
      },
    );

    await this.runs.save(updated);
    this.emitRunEvent(updated);
    return updated;
  }

  async cancelRun(runId: string): Promise<AgentWorkflowRun> {
    const existing = await this.getRun(runId);
    if (existing.status === 'completed' || existing.status === 'failed' || existing.status === 'cancelled') {
      throw new HttpError(409, 'AGENT_RUN_ALREADY_FINISHED', `Agent run "${runId}" is already ${existing.status}.`);
    }

    this.cancelled.add(runId);
    const now = new Date().toISOString();
    const updated: AgentWorkflowRun = {
      ...existing,
      status: 'cancelled',
      currentStepId: undefined,
      cancelledAt: now,
      updatedAt: now,
    };
    await this.runs.save(updated);
    return updated;
  }
}
