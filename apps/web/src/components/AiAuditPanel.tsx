import { useEffect, useMemo, useState } from 'react';
import { listAiAudits, reviewAiAuditFinding, runAiAudit } from '../api';
import type {
  AiAuditCheckResult,
  AiAuditFinding,
  AiAuditOutcome,
  AiAuditRun,
  AiAuditSeverity,
  EvidenceRef,
  NormalizedDocument,
} from '../types';
import { SpinnerIcon } from './icons';
import { buttonPrimary, buttonSecondary, EvidenceSources, formatTime, RunMeta, SavedPrompts, useDocumentSuggestions } from './IntelligenceShared';

const MAX_INSTRUCTIONS = 6_000;

const OUTCOME: Record<AiAuditOutcome, { label: string; tone: string }> = {
  passed: { label: 'Passed', tone: 'bg-notion-green-bg text-notion-green-fg' },
  needs_review: { label: 'Needs review', tone: 'bg-notion-yellow-bg text-[#89632a]' },
  failed: { label: 'Failed', tone: 'bg-notion-red-bg text-notion-red-fg' },
};

const RESULT: Record<AiAuditCheckResult, { icon: string; label: string; tone: string }> = {
  passed: { icon: '✓', label: 'Passed', tone: 'text-notion-green-fg' },
  failed: { icon: '✕', label: 'Failed', tone: 'text-notion-red-fg' },
  not_applicable: { icon: '–', label: 'Not applicable', tone: 'text-ink-faint' },
};

const SEVERITY_TONE: Record<AiAuditSeverity, string> = {
  critical: 'bg-notion-red-bg text-notion-red-fg',
  high: 'bg-notion-red-bg text-notion-red-fg',
  medium: 'bg-notion-orange-bg text-notion-orange-fg',
  low: 'bg-notion-yellow-bg text-[#89632a]',
};

export function AiAuditPanel({ documentId, result }: { documentId: string; result: NormalizedDocument }) {
  const [instructions, setInstructions] = useState('');
  const [runs, setRuns] = useState<AiAuditRun[]>([]);
  const [subTab, setSubTab] = useState<'audit' | 'history'>('audit');
  const [activeId, setActiveId] = useState<string | undefined>();
  const [historyId, setHistoryId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const evidenceById = useMemo(() => new Map(result.evidence.map((item) => [item.id, item])), [result.evidence]);
  const { suggestions, loading: loadingSuggestions } = useDocumentSuggestions(documentId);

  useEffect(() => {
    let cancelled = false;
    setRuns([]);
    setActiveId(undefined);
    setHistoryId(undefined);
    listAiAudits(documentId)
      .then((items) => {
        if (!cancelled) setRuns(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  const active = activeId ? runs.find((run) => run.id === activeId) : undefined;
  const historyRun = historyId ? runs.find((run) => run.id === historyId) : undefined;

  async function submit() {
    const text = instructions.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const run = await runAiAudit(documentId, { instructions: text });
      setRuns((items) => [run, ...items]);
      setActiveId(run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audit failed.');
    } finally {
      setBusy(false);
    }
  }

  async function review(run: AiAuditRun, finding: AiAuditFinding, status: 'accepted' | 'dismissed', note: string) {
    try {
      const updated = await reviewAiAuditFinding(run.id, finding.id, { status, ...(note.trim() ? { note: note.trim() } : {}) });
      setRuns((items) => items.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.');
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center gap-1 border-b border-surface-line">
        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`relative px-3 py-2 text-[13.5px] font-semibold transition ${
            subTab === 'audit' ? 'text-brand' : 'text-ink-muted hover:text-ink-strong'
          }`}
        >
          Audit
          {subTab === 'audit' ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand" /> : null}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('history')}
          className={`relative inline-flex items-center gap-1.5 px-3 py-2 text-[13.5px] font-semibold transition ${
            subTab === 'history' ? 'text-brand' : 'text-ink-muted hover:text-ink-strong'
          }`}
        >
          History
          {runs.length > 0 ? (
            <span className="rounded-full bg-surface-sidebar px-1.5 py-0.5 text-[11.5px] font-medium text-ink-muted">{runs.length}</span>
          ) : null}
          {subTab === 'history' ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand" /> : null}
        </button>
      </div>

      {subTab === 'audit' ? (
        <>
          <section className="rounded-md border border-surface-line bg-white p-4 shadow-sm">
            <h2 className="text-[14.5px] font-semibold text-ink-strong">AI audit</h2>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              List rules to verify against this document. AI checks each rule, cites evidence, and flags issues for review.
            </p>
            <textarea
              value={instructions}
              maxLength={MAX_INSTRUCTIONS}
              rows={5}
              onChange={(e) => setInstructions(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
              }}
              placeholder={
                suggestions?.auditPlaceholder ??
                (loadingSuggestions
                  ? 'Analyzing this document to suggest audit checks…'
                  : 'List one rule per line, e.g.\n- All required fields are present and filled in\n- Dates are valid and consistent\n- Totals and amounts match the line items')
              }
              className="mt-3 w-full resize-y rounded-md border border-surface-line px-3 py-2 font-mono text-[14px] leading-6 text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
            />
            {suggestions?.auditSuggestions.length || loadingSuggestions ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {loadingSuggestions && !suggestions?.auditSuggestions.length ? (
                  <span className="text-[12.5px] text-ink-faint">Generating audit templates for this document…</span>
                ) : (
                  <>
                    <span className="text-[12.5px] font-medium text-ink-faint">
                      Suggested for this {suggestions?.documentType || 'document'}:
                    </span>
                    {suggestions!.auditSuggestions.slice(0, 3).map((suggestion) => {
                      const label = suggestion
                        .split('\n')[0]
                        ?.replace(/^[-•*]\s*/, '')
                        .trim();
                      const selected = instructions.trim() === suggestion.trim();
                      return (
                        <button
                          key={suggestion}
                          type="button"
                          title={suggestion}
                          onClick={() => setInstructions(suggestion)}
                          className={`rounded-md border px-2.5 py-1 text-left text-[12.5px] transition ${
                            selected
                              ? 'border-brand bg-brand-soft text-brand'
                              : 'border-surface-line bg-surface-soft text-ink-muted hover:border-brand/40 hover:bg-brand-soft/40 hover:text-ink-strong'
                          }`}
                        >
                          {label || suggestion}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <SavedPrompts kind="audit" text={instructions} onPick={setInstructions} />
              <div className="flex items-center gap-3">
                <span className="text-[12.5px] text-ink-ghost">
                  {instructions.length}/{MAX_INSTRUCTIONS}
                </span>
                <button type="button" onClick={() => void submit()} disabled={busy || !instructions.trim()} className={`${buttonPrimary} inline-flex items-center gap-1.5`}>
                  {busy ? <SpinnerIcon className="h-4 w-4" /> : null}
                  {busy ? 'Auditing…' : 'Run audit'}
                </button>
              </div>
            </div>
            {error ? <p className="mt-3 whitespace-pre-line rounded-md bg-notion-red-bg px-3 py-2 text-[13px] text-notion-red-fg">{error}</p> : null}
          </section>

          {active ? (
            <AuditReport run={active} evidenceById={evidenceById} onReview={(finding, status, note) => void review(active, finding, status, note)} />
          ) : null}
        </>
      ) : historyRun ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setHistoryId(undefined)}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted transition hover:text-brand"
            >
              ← All audits
            </button>
            <span className="truncate text-[12.5px] text-ink-faint">{historyRun.instructions.split('\n')[0]}</span>
          </div>
          <AuditReport run={historyRun} evidenceById={evidenceById} onReview={(finding, status, note) => void review(historyRun, finding, status, note)} />
        </div>
      ) : (
        <section className="rounded-md border border-surface-line bg-white shadow-sm">
          {runs.length === 0 ? (
            <p className="px-4 py-8 text-center text-[13.5px] text-ink-faint">No audits yet.</p>
          ) : (
            <ul className="divide-y divide-surface-line">
              {runs.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => setHistoryId(run.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13.5px] transition hover:bg-surface-sidebar"
                  >
                    <span className="truncate font-medium text-ink-strong">{run.instructions.split('\n')[0]}</span>
                    <span className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-faint">
                      <span className={`rounded px-1.5 py-0.5 text-[11.5px] font-semibold ${OUTCOME[run.outcome].tone}`}>{OUTCOME[run.outcome].label}</span>
                      {formatTime(run.createdAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function AuditReport({
  run,
  evidenceById,
  onReview,
}: {
  run: AiAuditRun;
  evidenceById: Map<string, EvidenceRef>;
  onReview: (finding: AiAuditFinding, status: 'accepted' | 'dismissed', note: string) => void;
}) {
  const [view, setView] = useState<'report' | 'json'>('report');
  const [copied, setCopied] = useState(false);

  const counts = run.findings.reduce(
    (acc, finding) => ({ ...acc, [finding.result]: (acc[finding.result] ?? 0) + 1 }),
    {} as Partial<Record<AiAuditCheckResult, number>>,
  );
  const toReview = run.findings.filter((f) => f.result === 'failed' && !f.review).length;
  const outcome = OUTCOME[run.outcome];
  const jsonText = useMemo(() => JSON.stringify(run, null, 2), [run]);

  function copyJson() {
    void navigator.clipboard.writeText(jsonText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="space-y-3">
      <section className="rounded-md border border-surface-line bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className={`rounded-md px-2 py-0.5 text-[13px] font-semibold ${outcome.tone}`}>{outcome.label}</span>
            <span className="text-[13px] text-ink-muted">
              <strong className="font-semibold text-ink-strong">{counts.failed ?? 0}</strong> failed ·{' '}
              <strong className="font-semibold text-ink-strong">{counts.passed ?? 0}</strong> passed ·{' '}
              <strong className="font-semibold text-ink-strong">{counts.not_applicable ?? 0}</strong> not applicable
            </span>
          </div>
          <div className="flex items-center gap-2">
            {toReview > 0 ? (
              <span className="text-[13px] text-ink-faint">
                {toReview} finding{toReview === 1 ? '' : 's'} to review
              </span>
            ) : null}
            <div className="inline-flex rounded-md border border-surface-line bg-surface-soft p-0.5">
              <button
                type="button"
                onClick={() => setView('report')}
                className={`rounded px-2 py-0.5 text-[12.5px] font-medium transition ${
                  view === 'report' ? 'bg-white text-ink-strong shadow-xs' : 'text-ink-muted hover:text-ink-strong'
                }`}
              >
                Report
              </button>
              <button
                type="button"
                onClick={() => setView('json')}
                className={`rounded px-2 py-0.5 text-[12.5px] font-medium transition ${
                  view === 'json' ? 'bg-white text-ink-strong shadow-xs' : 'text-ink-muted hover:text-ink-strong'
                }`}
              >
                JSON
              </button>
            </div>
          </div>
        </div>
        {run.summary ? <p className="mt-2 text-[13px] leading-5 text-ink-muted">{run.summary}</p> : null}
        <div className="mt-1.5">
          <RunMeta {...run} />
        </div>
      </section>

      {view === 'json' ? (
        <section className="overflow-hidden rounded-md border border-surface-line bg-white shadow-sm">
          <div className="flex items-center justify-end border-b border-surface-line bg-surface-soft px-4 py-2">
            <button type="button" onClick={copyJson} className={buttonSecondary}>
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <pre className="max-h-[480px] overflow-auto bg-surface-soft/40 p-4 font-mono text-[13px] leading-5 text-ink">{jsonText}</pre>
        </section>
      ) : (
        <section className="overflow-hidden rounded-md border border-surface-line bg-white shadow-sm">
          <ol className="divide-y divide-surface-line">
            {run.findings.map((finding) => (
              <FindingRow key={finding.id} finding={finding} evidenceById={evidenceById} onReview={(status, note) => onReview(finding, status, note)} />
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function FindingRow({
  finding,
  evidenceById,
  onReview,
}: {
  finding: AiAuditFinding;
  evidenceById: Map<string, EvidenceRef>;
  onReview: (status: 'accepted' | 'dismissed', note: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [showNote, setShowNote] = useState(Boolean(finding.review?.note));
  const [note, setNote] = useState(finding.review?.note ?? '');
  const result = RESULT[finding.result];
  const dismissed = finding.review?.status === 'dismissed';
  const showActions = finding.result === 'failed' || finding.result === 'not_applicable';
  const severityLabel = finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1);

  function decide(status: 'accepted' | 'dismissed') {
    onReview(status, note);
    setEditing(false);
  }

  return (
    <li
      className={`px-4 py-3 ${finding.result === 'failed' && !dismissed ? 'border-l-4 border-l-notion-red-fg' : ''} ${dismissed ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-[14.5px] font-semibold text-ink-strong">{finding.description}</p>
            {finding.computed ? (
              <span className="rounded bg-notion-purple-bg px-1.5 py-0.5 text-[11.5px] font-medium text-notion-purple-fg" title="Calculated by code from the values the AI read">
                Calculated
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="text-[13px] leading-5 text-ink-muted">{finding.explanation}</p>
            {finding.evidenceIds.length > 0 ? <EvidenceSources ids={finding.evidenceIds} evidenceById={evidenceById} /> : null}
          </div>
        </div>

        <span
          className={`shrink-0 rounded-md px-2 py-0.5 text-[12.5px] font-medium ${
            finding.result === 'passed'
              ? 'bg-notion-green-bg text-notion-green-fg'
              : finding.result === 'failed'
                ? SEVERITY_TONE[finding.severity]
                : 'bg-notion-gray-bg text-notion-gray-fg'
          }`}
        >
          {finding.result === 'failed' ? `Failed · ${severityLabel}` : result.label}
        </span>
      </div>

      {finding.review && !editing ? (
        <p className="mt-2 text-[13px] text-ink-muted">
          <span className={`mr-1.5 rounded px-1.5 py-0.5 font-medium ${finding.review.status === 'accepted' ? 'bg-notion-red-bg text-notion-red-fg' : 'bg-notion-gray-bg text-notion-gray-fg'}`}>
            {finding.review.status === 'accepted' ? 'Accepted' : 'Dismissed'}
          </span>
          {finding.review.note ? <span className="text-ink">“{finding.review.note}” </span> : null}
          <span className="text-ink-faint">{formatTime(finding.review.reviewedAt)}</span>
          <button type="button" onClick={() => setEditing(true)} className="ml-2 text-brand hover:underline">
            Change
          </button>
        </p>
      ) : showActions || editing ? (
        <div className="mt-3 space-y-2">
          {showNote ? (
            <input
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add a review note (optional)"
              className="w-full rounded-md border border-surface-line px-2.5 py-1.5 text-[13px] outline-none focus:border-brand"
            />
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!showNote ? (
              <button type="button" onClick={() => setShowNote(true)} className={buttonSecondary}>
                Add note
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5">
              {editing ? (
                <button type="button" onClick={() => setEditing(false)} className="mr-1 text-[13px] text-ink-faint hover:underline">
                  Cancel
                </button>
              ) : null}
              <button type="button" onClick={() => decide('dismissed')} className={buttonSecondary} title="Not an issue; ignore it in the outcome">
                Dismiss
              </button>
              <button type="button" onClick={() => decide('accepted')} className={buttonPrimary} title="Confirm this is a real issue">
                Accept
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </li>
  );
}
