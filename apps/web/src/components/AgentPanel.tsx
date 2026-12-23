import { useCallback, useEffect, useState } from 'react';
import { approveAgentRun, cancelAgentRun, listAgentRuns, listAgentWorkflows, startAgentRun } from '../api';
import type { AgentWorkflowDefinition, AgentWorkflowRun } from '../types';
import { ChevronRightIcon, SpinnerIcon } from './icons';

const STATUS_TONE: Record<AgentWorkflowRun['status'], string> = {
  pending: 'bg-notion-gray-bg text-notion-gray-fg',
  running: 'bg-notion-blue-bg text-notion-blue-fg',
  waiting_approval: 'bg-notion-yellow-bg text-[#89632a]',
  completed: 'bg-notion-green-bg text-notion-green-fg',
  failed: 'bg-notion-red-bg text-notion-red-fg',
  cancelled: 'bg-notion-gray-bg text-notion-gray-fg',
};

export function AgentPanel({ documentId }: { documentId: string }) {
  const [workflows, setWorkflows] = useState<AgentWorkflowDefinition[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState('full-document-audit');
  const [runs, setRuns] = useState<AgentWorkflowRun[]>([]);
  const [activeRunId, setActiveRunId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [wfList, runList] = await Promise.all([listAgentWorkflows(), listAgentRuns(documentId)]);
      setWorkflows(wfList);
      if (wfList[0] && !wfList.some((w) => w.id === selectedWorkflowId)) {
        setSelectedWorkflowId(wfList[0].id);
      }
      setRuns(runList);
      setActiveRunId(runList[0]?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load agent workflows.');
    } finally {
      setLoading(false);
    }
  }, [documentId, selectedWorkflowId]);

  useEffect(() => {
    void load();
  }, [documentId]);

  const activeRun = runs.find((r) => r.id === activeRunId) ?? runs[0];
  const selectedWorkflow = workflows.find((w) => w.id === selectedWorkflowId);

  async function handleStart() {
    if (!selectedWorkflowId) return;
    setBusy(true);
    setError(undefined);
    try {
      const run = await startAgentRun(documentId, selectedWorkflowId);
      setRuns((prev) => [run, ...prev]);
      setActiveRunId(run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Workflow failed to start.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDecision(runId: string, approved: boolean) {
    setBusy(true);
    setError(undefined);
    try {
      const updated = await approveAgentRun(runId, { approved, reviewer: 'Workspace user', note: note.trim() || undefined });
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit approval decision.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(runId: string) {
    setBusy(true);
    setError(undefined);
    try {
      const updated = await cancelAgentRun(runId);
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel run.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-xs text-ink-muted">
        <SpinnerIcon className="h-4 w-4" /> Loading agent workflows…
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm">
      <section className="rounded-xl border border-surface-line bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedWorkflowId}
            onChange={(e) => setSelectedWorkflowId(e.target.value)}
            aria-label="Agent workflow"
            className="rounded-lg border border-surface-line bg-white px-3 py-2 text-[13px] font-medium text-ink-strong focus:border-brand focus:outline-none"
          >
            {workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name} (v{wf.version})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStart()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
          >
            {busy ? <SpinnerIcon className="h-3.5 w-3.5" /> : null}
            {busy ? 'Running workflow…' : 'Run workflow'}
          </button>
        </div>
        {selectedWorkflow ? (
          <p className="mt-2 text-xs text-ink-muted">{selectedWorkflow.description}</p>
        ) : null}
      </section>

      {error ? (
        <p className="rounded-lg bg-notion-red-bg px-3 py-2 text-xs text-notion-red-fg">{error}</p>
      ) : null}

      {runs.length > 1 ? (
        <div className="flex flex-wrap gap-1.5">
          {runs.map((run) => (
            <button
              key={run.id}
              type="button"
              onClick={() => setActiveRunId(run.id)}
              className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                run.id === activeRun?.id
                  ? 'border-brand bg-brand-soft font-semibold text-brand'
                  : 'border-surface-line bg-white text-ink-muted hover:bg-surface-soft'
              }`}
            >
              {run.workflowName} · {run.status.replace('_', ' ')}
            </button>
          ))}
        </div>
      ) : null}

      {activeRun ? (
        <section className="overflow-hidden rounded-xl border border-surface-line bg-white shadow-card">
          <div className="flex flex-wrap items-center gap-2 border-b border-surface-line bg-surface-soft/60 px-4 py-3">
            <span className="text-sm font-semibold text-ink-strong">{activeRun.workflowName}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_TONE[activeRun.status]}`}>
              {activeRun.status.replace('_', ' ')}
            </span>
            <span className="ml-auto" />
            {activeRun.status === 'waiting_approval' || activeRun.status === 'running' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCancel(activeRun.id)}
                className="rounded-md border border-notion-red-fg/40 px-2 py-0.5 text-[11px] font-medium text-notion-red-fg hover:bg-notion-red-bg"
              >
                Cancel
              </button>
            ) : null}
          </div>

          {activeRun.status === 'waiting_approval' ? (
            <div className="border-b border-surface-line bg-notion-yellow-bg/60 px-4 py-3">
              <p className="text-xs font-semibold text-[#89632a]">Human approval checkpoint</p>
              <p className="mt-0.5 text-xs text-ink">
                {String(
                  activeRun.traces.find((t) => t.status === 'waiting_approval')?.output?.approvalMessage ??
                    'Approve to continue the workflow or reject to stop.',
                )}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional reviewer note"
                  className="min-w-[200px] flex-1 rounded-lg border border-surface-line bg-white px-2.5 py-1.5 text-xs text-ink-strong focus:border-brand focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDecision(activeRun.id, true)}
                  className="rounded-lg bg-notion-green-fg px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  Approve & Resume
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDecision(activeRun.id, false)}
                  className="rounded-lg border border-notion-red-fg/40 bg-white px-3 py-1.5 text-xs font-semibold text-notion-red-fg hover:bg-notion-red-bg disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </div>
          ) : null}

          <div className="divide-y divide-surface-line">
            {activeRun.traces.map((trace) => (
              <details key={`${trace.stepId}-${trace.startedAt}`} className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 text-xs hover:bg-surface-soft/60">
                  <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform group-open:rotate-90 group-open:text-brand" />
                  <span className="font-semibold text-ink-strong">{trace.stepName}</span>
                  {trace.agent ? (
                    <span className="rounded bg-surface-sidebar px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                      {trace.agent}
                    </span>
                  ) : null}
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_TONE[trace.status === 'skipped' ? 'pending' : trace.status]}`}>
                    {trace.status.replace('_', ' ')}
                  </span>
                  {trace.toolCalls.length > 0 ? (
                    <span className="text-[11px] text-ink-faint">
                      {trace.toolCalls.length} tool {trace.toolCalls.length === 1 ? 'call' : 'calls'}
                    </span>
                  ) : null}
                  {trace.durationMs !== undefined ? (
                    <span className="ml-auto font-mono text-[11px] text-ink-faint">{trace.durationMs} ms</span>
                  ) : null}
                </summary>
                <div className="space-y-2 border-t border-surface-line bg-surface-soft/30 px-4 py-3 text-xs">
                  {trace.toolCalls.length > 0 ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Tool calls</p>
                      {trace.toolCalls.map((tc, i) => (
                        <div key={i} className="flex items-center gap-2 font-mono text-[11px] text-ink">
                          <span className={tc.status === 'succeeded' ? 'text-notion-green-fg' : 'text-notion-red-fg'}>
                            {tc.status === 'succeeded' ? '✓' : '✕'}
                          </span>
                          <span>{tc.tool}</span>
                          <span className="text-ink-faint">({tc.durationMs} ms)</span>
                          {tc.error ? <span className="text-notion-red-fg">{tc.error}</span> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {trace.output ? (
                    <pre className="max-h-48 overflow-auto rounded-lg border border-surface-line bg-white p-2.5 font-mono text-[11px] text-ink">
                      {JSON.stringify(trace.output, null, 2)}
                    </pre>
                  ) : null}
                  {trace.error ? <p className="text-notion-red-fg">{trace.error}</p> : null}
                </div>
              </details>
            ))}
          </div>
        </section>
      ) : (
        <p className="rounded-xl border border-dashed border-surface-line px-4 py-8 text-center text-xs text-ink-faint">
          No agent workflow runs yet. Select a workflow above and click Run workflow.
        </p>
      )}
    </div>
  );
}
