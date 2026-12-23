import type { AgentWorkflowRun } from 'shared-types';

export interface AgentRunRepository {
  create(run: AgentWorkflowRun): Promise<void>;
  save(run: AgentWorkflowRun): Promise<void>;
  findById(id: string): Promise<AgentWorkflowRun | undefined>;
  list(documentId?: string): Promise<AgentWorkflowRun[]>;
}
