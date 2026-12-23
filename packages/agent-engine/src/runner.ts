import type {
  AgentCheckpointApproval,
  AgentStepTrace,
  AgentToolCallTrace,
  AgentWorkflowDefinition,
  AgentWorkflowRun,
  ExtractionFieldSchema,
  WorkflowStepCondition,
  WorkflowStepDefinition,
} from 'shared-types';
import { SPECIALIST_AGENTS, type SpecialistAgent } from './agents';
import type { ToolRegistry } from './tools';

export interface RunWorkflowOptions {
  runId: string;
  documentId: string;
  workflow: AgentWorkflowDefinition;
  tools: ToolRegistry;
  auditConfigId?: string;
  extractionSchema?: ExtractionFieldSchema[];
  agents?: Partial<Record<keyof typeof SPECIALIST_AGENTS, SpecialistAgent>>;
  isCancelled?: () => boolean;
}

function getByPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

export function evaluateCondition(state: Record<string, unknown>, condition: WorkflowStepCondition): boolean {
  const value = getByPath(state, condition.path);
  if (condition.exists !== undefined) {
    const present = value !== undefined && value !== null;
    if (present !== condition.exists) return false;
  }
  if (condition.equals !== undefined && value !== condition.equals) return false;
  if (condition.notEquals !== undefined && value === condition.notEquals) return false;
  return true;
}

class PauseForApproval extends Error {
  constructor(public readonly stepId: string) {
    super(`Paused at checkpoint ${stepId}`);
  }
}

class RunCancelled extends Error {
  constructor() {
    super('Workflow run cancelled.');
  }
}

export class AgentWorkflowRunner {
  async start(options: RunWorkflowOptions): Promise<AgentWorkflowRun> {
    const now = new Date().toISOString();
    const run: AgentWorkflowRun = {
      id: options.runId,
      workflowId: options.workflow.id,
      workflowName: options.workflow.name,
      workflowVersion: options.workflow.version,
      documentId: options.documentId,
      status: 'running',
      state: {},
      traces: [],
      createdAt: now,
      updatedAt: now,
    };
    return this.execute(run, options);
  }

  async resume(
    run: AgentWorkflowRun,
    approval: AgentCheckpointApproval,
    options: Omit<RunWorkflowOptions, 'runId' | 'documentId'>,
  ): Promise<AgentWorkflowRun> {
    if (run.status !== 'waiting_approval' || !run.currentStepId) {
      throw new Error(`Run "${run.id}" is not waiting for approval.`);
    }

    const updated: AgentWorkflowRun = {
      ...run,
      state: { ...run.state },
      traces: run.traces.map((t) =>
        t.stepId === run.currentStepId && t.status === 'waiting_approval'
          ? {
              ...t,
              status: approval.decision === 'approved' ? 'completed' : 'failed',
              approval,
              completedAt: approval.decidedAt,
              durationMs: Math.max(0, Date.parse(approval.decidedAt) - Date.parse(t.startedAt)),
              ...(approval.decision === 'rejected' ? { error: approval.note || 'Rejected by human reviewer.' } : {}),
            }
          : t,
      ),
      updatedAt: approval.decidedAt,
    };

    if (approval.decision === 'rejected') {
      updated.status = 'failed';
      updated.error = approval.note || 'Workflow rejected at human approval checkpoint.';
      updated.completedAt = approval.decidedAt;
      updated.currentStepId = undefined;
      return updated;
    }

    updated.status = 'running';
    updated.currentStepId = undefined;
    return this.execute(updated, { ...options, runId: run.id, documentId: run.documentId });
  }

  private async execute(run: AgentWorkflowRun, options: RunWorkflowOptions): Promise<AgentWorkflowRun> {
    const completedIds = new Set(run.traces.filter((t) => t.status === 'completed').map((t) => t.stepId));

    try {
      await this.runSteps(run, options.workflow.steps, completedIds, options);
      const finishedAt = new Date().toISOString();
      run.status = 'completed';
      run.currentStepId = undefined;
      run.completedAt = finishedAt;
      run.updatedAt = finishedAt;
    } catch (err) {
      const now = new Date().toISOString();
      if (err instanceof PauseForApproval) {
        run.status = 'waiting_approval';
        run.currentStepId = err.stepId;
        run.updatedAt = now;
      } else if (err instanceof RunCancelled) {
        run.status = 'cancelled';
        run.cancelledAt = now;
        run.updatedAt = now;
        run.currentStepId = undefined;
      } else {
        run.status = 'failed';
        run.error = err instanceof Error ? err.message : String(err);
        run.completedAt = now;
        run.updatedAt = now;
        run.currentStepId = undefined;
      }
    }

    return run;
  }

  private async runSteps(
    run: AgentWorkflowRun,
    steps: WorkflowStepDefinition[],
    completedIds: Set<string>,
    options: RunWorkflowOptions,
  ): Promise<void> {
    for (const step of steps) {
      if (options.isCancelled?.()) throw new RunCancelled();
      if (completedIds.has(step.id)) continue;

      run.currentStepId = step.id;

      if (step.type === 'parallel') {
        const startedAt = new Date().toISOString();
        const childSteps = step.steps ?? [];
        await Promise.all(childSteps.map((child) => this.runSingleStep(run, child, completedIds, options)));
        const completedAt = new Date().toISOString();
        run.traces.push({
          stepId: step.id,
          stepName: step.name,
          type: 'parallel',
          status: 'completed',
          attempts: 1,
          startedAt,
          completedAt,
          durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
          toolCalls: [],
        });
        completedIds.add(step.id);
        continue;
      }

      if (step.type === 'condition') {
        const startedAt = new Date().toISOString();
        const matched = step.condition ? evaluateCondition(run.state, step.condition) : false;
        const branch = matched ? (step.onTrue ?? []) : (step.onFalse ?? []);
        await this.runSteps(run, branch, completedIds, options);
        const completedAt = new Date().toISOString();
        run.traces.push({
          stepId: step.id,
          stepName: step.name,
          type: 'condition',
          status: 'completed',
          attempts: 1,
          startedAt,
          completedAt,
          durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
          toolCalls: [],
          output: { matched },
        });
        completedIds.add(step.id);
        continue;
      }

      await this.runSingleStep(run, step, completedIds, options);
    }
  }

  private async runSingleStep(
    run: AgentWorkflowRun,
    step: WorkflowStepDefinition,
    completedIds: Set<string>,
    options: RunWorkflowOptions,
  ): Promise<void> {
    if (options.isCancelled?.()) throw new RunCancelled();
    if (completedIds.has(step.id)) return;

    if (step.type === 'checkpoint') {
      const startedAt = new Date().toISOString();
      run.traces.push({
        stepId: step.id,
        stepName: step.name,
        type: 'checkpoint',
        status: 'waiting_approval',
        attempts: 1,
        startedAt,
        toolCalls: [],
        output: { approvalMessage: step.approvalMessage ?? 'Approval required to continue.' },
      });
      throw new PauseForApproval(step.id);
    }

    if (!step.agent) {
      throw new Error(`Step "${step.id}" has type "agent" but no agent role specified.`);
    }

    const agentFn = options.agents?.[step.agent] ?? SPECIALIST_AGENTS[step.agent];
    if (!agentFn) {
      throw new Error(`Unknown specialist agent "${step.agent}".`);
    }

    const maxAttempts = (step.maxRetries ?? 0) + 1;
    const startedAt = new Date().toISOString();
    const toolCalls: AgentToolCallTrace[] = [];
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const result = await agentFn({
          documentId: options.documentId,
          state: run.state,
          tools: options.tools,
          toolCalls,
          options: {
            auditConfigId: options.auditConfigId,
            extractionSchema: options.extractionSchema,
          },
        });

        run.state[result.stateKey] = result.data;
        const completedAt = new Date().toISOString();
        const trace: AgentStepTrace = {
          stepId: step.id,
          stepName: step.name,
          type: 'agent',
          agent: step.agent,
          status: 'completed',
          attempts: attempt,
          startedAt,
          completedAt,
          durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
          toolCalls,
          output: result.data,
          handoffTo: result.handoffTo ?? step.handoffTo,
        };
        run.traces.push(trace);
        completedIds.add(step.id);
        return;
      } catch (err) {
        lastError = err;
      }
    }

    const completedAt = new Date().toISOString();
    const message = lastError instanceof Error ? lastError.message : String(lastError);
    run.traces.push({
      stepId: step.id,
      stepName: step.name,
      type: 'agent',
      agent: step.agent,
      status: 'failed',
      attempts: maxAttempts,
      startedAt,
      completedAt,
      durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
      toolCalls,
      error: message,
    });
    throw lastError instanceof Error ? lastError : new Error(message);
  }
}
