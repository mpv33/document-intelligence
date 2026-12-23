import { describe, expect, it } from 'vitest';
import { AgentWorkflowRunner, BUILTIN_WORKFLOWS, getBuiltinWorkflow, ToolRegistry } from 'agent-engine';
import type { AgentWorkflowDefinition, NormalizedDocument } from 'shared-types';

const SAMPLE_DOC: NormalizedDocument = {
  id: 'doc_1',
  source: { filename: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: 1024, sha256: 'abc' },
  status: 'completed',
  metadata: { title: 'Invoice 101', pageCount: 1 },
  text: 'Invoice 101 Total $500',
  pages: [{ pageNumber: 1, text: 'Invoice 101 Total $500', ocrApplied: false, blocks: [], tables: [] }],
  tables: [],
  evidence: [{ id: 'ev_1', source: 'embedded-text', text: 'Invoice 101', location: { pageNumber: 1 } }],
  warnings: [],
  errors: [],
  stages: [],
  processedAt: new Date().toISOString(),
};

function makeTools(options: { highSeverity?: boolean; failClassifyOnce?: boolean } = {}): ToolRegistry {
  let classifyAttempts = 0;
  const registry = new ToolRegistry();
  registry
    .register({
      name: 'get_document',
      description: 'Get doc',
      deterministic: true,
      handler: async () => SAMPLE_DOC,
    })
    .register({
      name: 'classify_document',
      description: 'Classify doc',
      deterministic: false,
      handler: async () => {
        classifyAttempts += 1;
        if (options.failClassifyOnce && classifyAttempts === 1) {
          throw new Error('Transient provider error');
        }
        return { data: { label: 'invoice', confidence: 0.94, reasoning: 'Contains invoice total.' } };
      },
    })
    .register({
      name: 'extract_fields',
      description: 'Extract fields',
      deterministic: false,
      handler: async () => ({
        data: {
          fields: {
            title: { value: 'Invoice 101', confidence: 0.95, evidenceIds: ['ev_1'] },
            date: { value: '2026-01-15', confidence: 0.9, evidenceIds: ['ev_1'] },
          },
          missingRequired: [],
        },
      }),
    })
    .register({
      name: 'analyze_document',
      description: 'Analyze doc',
      deterministic: false,
      handler: async () => ({
        data: {
          overview: 'Analysis complete.',
          findings: options.highSeverity
            ? [{ title: 'Duplicate invoice', severity: 'high', detail: 'Matches prior invoice.', evidenceIds: ['ev_1'] }]
            : [],
        },
      }),
    });
  return registry;
}

describe('agent-engine', () => {
  it('runs sequential + parallel workflow with retries and records traces', async () => {
    const runner = new AgentWorkflowRunner();
    const workflow = getBuiltinWorkflow('full-document-audit')!;
    const run = await runner.start({
      runId: 'run_1',
      documentId: 'doc_1',
      workflow,
      tools: makeTools({ highSeverity: false, failClassifyOnce: true }),
    });

    expect(run.status).toBe('completed');
    expect(run.traces.some((t) => t.stepId === 'classify' && t.attempts === 2)).toBe(true);
    expect(run.traces.some((t) => t.stepId === 'parallel_analysis' && t.type === 'parallel')).toBe(true);
    expect(run.state.classification).toMatchObject({ label: 'invoice' });
    expect(run.state.auditFindings).toMatchObject({ recommendation: 'ready' });
  });

  it('pauses at human approval checkpoint and resumes when approved', async () => {
    const runner = new AgentWorkflowRunner();
    const workflow = getBuiltinWorkflow('full-document-audit')!;
    const tools = makeTools({ highSeverity: true });

    const paused = await runner.start({
      runId: 'run_2',
      documentId: 'doc_1',
      workflow,
      tools,
    });

    expect(paused.status).toBe('waiting_approval');
    expect(paused.currentStepId).toBe('human_approval');

    const resumed = await runner.resume(
      paused,
      { decision: 'approved', reviewer: 'alice', note: 'Verified', decidedAt: new Date().toISOString() },
      { workflow, tools },
    );

    expect(resumed.status).toBe('completed');
    expect(resumed.traces.find((t) => t.stepId === 'human_approval')?.approval?.decision).toBe('approved');
    expect(resumed.state.auditFindings).toMatchObject({ recommendation: 'review_required' });
  });

  it('marks run failed when human rejects checkpoint', async () => {
    const runner = new AgentWorkflowRunner();
    const workflow = getBuiltinWorkflow('human-reviewed-extraction')!;
    const tools = makeTools();

    const paused = await runner.start({ runId: 'run_3', documentId: 'doc_1', workflow, tools });
    expect(paused.status).toBe('waiting_approval');

    const rejected = await runner.resume(
      paused,
      { decision: 'rejected', reviewer: 'bob', note: 'Wrong file', decidedAt: new Date().toISOString() },
      { workflow, tools },
    );
    expect(rejected.status).toBe('failed');
    expect(rejected.error).toContain('Wrong file');
  });

  it('supports cancellation before step execution', async () => {
    const runner = new AgentWorkflowRunner();
    const workflow: AgentWorkflowDefinition = BUILTIN_WORKFLOWS[1]!;
    const run = await runner.start({
      runId: 'run_4',
      documentId: 'doc_1',
      workflow,
      tools: makeTools(),
      isCancelled: () => true,
    });

    expect(run.status).toBe('cancelled');
    expect(run.cancelledAt).toBeDefined();
  });
});
