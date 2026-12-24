import { useEffect, useMemo, useState } from 'react';
import { listFieldRuns, reviewFieldValue, runFields } from '../api';
import type { FieldReviewStatus, FieldRun, NormalizedDocument, PromptFieldValue } from '../types';
import { SpinnerIcon } from './icons';
import { buttonPrimary, EvidenceSources, formatTime, RunMeta, SavedPrompts, useDocumentSuggestions } from './IntelligenceShared';

const MAX_PROMPT = 2_000;
const APPROVAL_THRESHOLD = 0.85;

function needsHumanApproval(entry?: PromptFieldValue): boolean {
  if (entry?.review) return false;
  if (!entry || entry.value === null) return true;
  if (entry.confidence === undefined) return true;
  return entry.confidence < APPROVAL_THRESHOLD;
}

const REVIEW_BADGE: Record<FieldReviewStatus, { label: string; tone: string }> = {
  approved: { label: 'Approved', tone: 'bg-notion-green-bg text-notion-green-fg' },
  edited: { label: 'Edited', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
  rejected: { label: 'Rejected', tone: 'bg-notion-red-bg text-notion-red-fg' },
};

function formatValue(value: PromptFieldValue['value']): string {
  if (value === null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString();
  return value;
}

function ConfidenceBadge({ score }: { score?: number }) {
  if (score === undefined) {
    return (
      <span className="inline-flex items-center rounded bg-notion-gray-bg px-1.5 py-0.5 text-[12px] font-medium text-notion-gray-fg">
        No score
      </span>
    );
  }
  const pct = Math.round(score * 100);
  const tone =
    pct >= 85
      ? 'bg-notion-green-bg text-notion-green-fg'
      : pct >= 60
        ? 'bg-notion-orange-bg text-notion-orange-fg'
        : 'bg-notion-red-bg text-notion-red-fg';
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[12.5px] font-medium ${tone}`}>
      {pct}%
    </span>
  );
}

export function FieldsPanel({ documentId, result }: { documentId: string; result: NormalizedDocument }) {
  const [prompt, setPrompt] = useState('');
  const [runs, setRuns] = useState<FieldRun[]>([]);
  const [activeId, setActiveId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [subTab, setSubTab] = useState<'extract' | 'history'>('extract');
  const [historyId, setHistoryId] = useState<string | undefined>();
  const [viewMode, setViewMode] = useState<'table' | 'json'>('table');
  const [reviewingField, setReviewingField] = useState<string | null>(null);
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [changingField, setChangingField] = useState<string | null>(null);
  const evidenceById = useMemo(() => new Map(result.evidence.map((item) => [item.id, item])), [result.evidence]);
  const { suggestions, loading: loadingSuggestions } = useDocumentSuggestions(documentId);

  useEffect(() => {
    let cancelled = false;
    setRuns([]);
    setActiveId(undefined);
    setHistoryId(undefined);
    listFieldRuns(documentId)
      .then((items) => {
        if (!cancelled) setRuns(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  const latestRun = activeId ? runs.find((run) => run.id === activeId) : undefined;
  const historyRun = historyId ? runs.find((run) => run.id === historyId) : undefined;
  const active = subTab === 'extract' ? latestRun : historyRun;

  async function submit() {
    const text = prompt.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const run = await runFields(documentId, text);
      setRuns((items) => [run, ...items]);
      setActiveId(run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setBusy(false);
    }
  }

  async function copyJson(run: FieldRun) {
    await navigator.clipboard.writeText(JSON.stringify(run, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  async function handleReview(
    run: FieldRun,
    fieldName: string,
    status: FieldReviewStatus,
    editedValue?: PromptFieldValue['value'],
  ) {
    setReviewingField(fieldName);
    setError(null);
    try {
      const updated = await reviewFieldValue(documentId, run.id, fieldName, {
        status,
        ...(status === 'edited' ? { editedValue } : {}),
      });
      setRuns((items) => items.map((item) => (item.id === updated.id ? updated : item)));
      setEditingField(null);
      setChangingField(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setReviewingField(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div role="tablist" aria-label="Custom fields sections" className="inline-flex rounded-md border border-surface-line bg-white p-0.5 shadow-sm">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'extract'}
            onClick={() => setSubTab('extract')}
            className={`rounded px-3 py-1.5 text-[13px] font-medium transition ${
              subTab === 'extract' ? 'bg-brand text-white shadow-sm' : 'text-ink-muted hover:text-ink-strong'
            }`}
          >
            Extract
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'history'}
            onClick={() => {
              setSubTab('history');
              setHistoryId(undefined);
            }}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-[13px] font-medium transition ${
              subTab === 'history' ? 'bg-brand text-white shadow-sm' : 'text-ink-muted hover:text-ink-strong'
            }`}
          >
            History
            <span
              className={`rounded-full px-1.5 text-[11.5px] font-semibold ${
                subTab === 'history' ? 'bg-white/20 text-white' : 'bg-surface-sidebar text-ink-muted'
              }`}
            >
              {runs.length}
            </span>
          </button>
        </div>
      </div>

      {subTab === 'extract' ? (
      <section className="rounded-md border border-surface-line bg-white p-4 shadow-sm">
        <h2 className="text-[14.5px] font-semibold text-ink-strong">Custom fields</h2>
        <p className="mt-0.5 text-[13px] text-ink-muted">
          Describe the data you need. Answers come only from this document, with a source and confidence for each value.
        </p>
        <textarea
          value={prompt}
          maxLength={MAX_PROMPT}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
          }}
          placeholder={
            suggestions?.fieldsPlaceholder
              ? suggestions.fieldsPlaceholder.replace(/^e\.g\.\s*/i, '')
              : loadingSuggestions
                ? 'Analyzing this document…'
                : 'Name, dates, totals, and other key details'
          }
          className="mt-3 w-full resize-y rounded-md border border-surface-line px-3 py-2 text-[14.5px] text-ink outline-none transition placeholder:text-ink-ghost focus:border-brand focus:ring-2 focus:ring-brand/15"
        />
        {!prompt && suggestions?.fieldsSuggestions.length ? (
          <div className="mt-3">
            <p className="mb-1.5 text-[12.5px] font-medium text-ink-faint">Suggested for this {suggestions.documentType}</p>
            <ul className="space-y-1">
              {suggestions.fieldsSuggestions.map((example) => (
                <li key={example}>
                  <button
                    type="button"
                    onClick={() => setPrompt(example)}
                    className="flex w-full items-center gap-2 rounded-md border border-transparent px-2.5 py-1.5 text-left text-[13.5px] text-ink-muted transition hover:border-surface-line hover:bg-surface-soft hover:text-ink-strong"
                  >
                    <span className="text-brand">+</span>
                    <span className="min-w-0 truncate">{example}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <SavedPrompts kind="fields" text={prompt} onPick={setPrompt} />
          <div className="flex items-center gap-3">
            <span className="text-[12.5px] text-ink-ghost">
              {prompt.length}/{MAX_PROMPT}
            </span>
            <button type="button" onClick={() => void submit()} disabled={busy || !prompt.trim()} className={`${buttonPrimary} inline-flex items-center gap-1.5`}>
              {busy ? <SpinnerIcon className="h-4 w-4" /> : null}
              {busy ? 'Extracting…' : 'Extract fields'}
            </button>
          </div>
        </div>
        {error ? <p className="mt-3 whitespace-pre-line rounded-md bg-notion-red-bg px-3 py-2 text-[13px] text-notion-red-fg">{error}</p> : null}
      </section>
      ) : historyRun ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryId(undefined)}
            className="inline-flex items-center gap-1 rounded-md border border-surface-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-strong shadow-sm transition hover:bg-surface-soft"
          >
            ← All runs
          </button>
          <span className="text-[12.5px] text-ink-faint">Run from {formatTime(historyRun.createdAt)}</span>
        </div>
      ) : (
        <section className="overflow-hidden rounded-md border border-surface-line bg-white shadow-sm">
          {runs.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13.5px] text-ink-faint">
              No extractions yet for this document. Run a prompt in the Extract tab to see history here.
            </p>
          ) : (
            <ul className="divide-y divide-surface-line">
              {runs.map((run) => {
                const found = run.fields.filter((field) => run.values[field.name]?.value !== null && run.values[field.name] !== undefined).length;
                return (
                  <li key={run.id}>
                    <button
                      type="button"
                      onClick={() => setHistoryId(run.id)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13.5px] transition hover:bg-surface-soft"
                    >
                      <span className="truncate font-medium text-ink-strong">{run.prompt}</span>
                      <span className="flex shrink-0 items-center gap-2 text-[12.5px] text-ink-faint">
                        {found}/{run.fields.length} found · {formatTime(run.createdAt)}
                        <span aria-hidden className="text-ink-ghost">›</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {active ? (
        <section className="rounded-md border border-surface-line bg-white shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-surface-line px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-[14.5px] font-medium text-ink-strong" title={active.prompt}>
                “{active.prompt}”
              </p>
              <div className="mt-1">
                <RunMeta {...active} />
              </div>
            </div>
            <div className="inline-flex rounded-md border border-surface-line bg-surface-soft p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`rounded px-2.5 py-1 text-[12.5px] font-medium transition ${
                  viewMode === 'table' ? 'bg-white text-brand shadow-sm' : 'text-ink-muted hover:text-ink-strong'
                }`}
              >
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('json')}
                className={`rounded px-2.5 py-1 text-[12.5px] font-medium transition ${
                  viewMode === 'json' ? 'bg-white text-brand shadow-sm' : 'text-ink-muted hover:text-ink-strong'
                }`}
              >
                JSON
              </button>
            </div>
          </div>

          {(() => {
            const pendingCount = active.fields.filter((f) => needsHumanApproval(active.values[f.name])).length;
            const reviewedCount = active.fields.filter((f) => Boolean(active.values[f.name]?.review)).length;
            if (pendingCount === 0 && reviewedCount === 0) return null;
            return (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b border-surface-line px-4 py-2.5 text-[13px] ${
                  pendingCount > 0 ? 'bg-notion-orange-bg/60 text-notion-orange-fg' : 'bg-notion-green-bg/60 text-notion-green-fg'
                }`}
              >
                <span className="font-medium">
                  {pendingCount > 0
                    ? `${pendingCount} field${pendingCount === 1 ? '' : 's'} below 85% confidence require human approval`
                    : 'All low-confidence fields have been reviewed'}
                </span>
                {reviewedCount > 0 ? (
                  <span className="text-[12.5px]">
                    {reviewedCount} of {active.fields.length} reviewed
                  </span>
                ) : null}
              </div>
            );
          })()}

          {viewMode === 'json' ? (
            <div className="relative bg-surface-soft">
              <button
                type="button"
                onClick={() => void copyJson(active)}
                className="absolute right-3 top-3 rounded-md border border-surface-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-strong shadow-sm transition hover:bg-surface-hover"
              >
                {copied ? 'Copied' : 'Copy JSON'}
              </button>
              <pre className="max-h-[520px] overflow-auto p-4 pr-28 font-mono text-[13px] leading-relaxed text-ink">
                {JSON.stringify(active, null, 2)}
              </pre>
            </div>
          ) : (
          <div className="overflow-x-auto">
          <table className="min-w-full whitespace-nowrap text-left text-[14px]">
            <thead>
              <tr className="border-y border-surface-line bg-surface-sidebar/60 text-[12.5px] uppercase tracking-wide text-ink-faint">
                <th className="px-4 py-2 font-semibold">Field</th>
                <th className="px-4 py-2 font-semibold">Value</th>
                <th className="px-4 py-2 font-semibold">Confidence</th>
                <th className="px-4 py-2 font-semibold">Source</th>
                <th className="px-4 py-2 font-semibold">Approval</th>
              </tr>
            </thead>
            <tbody>
              {active.fields.map((field) => {
                const entry = active.values[field.name];
                const missing = !entry || entry.value === null;
                const flagged = needsHumanApproval(entry);
                const isEditing = editingField === field.name;
                const isChanging = changingField === field.name;
                const isSaving = reviewingField === field.name;
                return (
                  <tr
                    key={field.name}
                    className={`border-b border-surface-line align-middle last:border-0 ${
                      flagged ? 'bg-notion-orange-bg/25' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-ink-strong" title={field.description}>{field.name}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            className="w-56 rounded-md border border-brand bg-white px-2.5 py-1 text-[13.5px] text-ink-strong outline-none focus:ring-2 focus:ring-brand/15"
                            placeholder="Enter corrected value"
                          />
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleReview(active, field.name, 'edited', editDraft.trim() || null)}
                            className="rounded-md bg-brand px-2.5 py-1 text-[12.5px] font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
                          >
                            {isSaving ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => setEditingField(null)}
                            className="rounded-md border border-surface-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-strong hover:bg-surface-soft"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : missing ? (
                        <span className="rounded bg-notion-gray-bg px-1.5 py-0.5 text-[13px] text-notion-gray-fg" title={entry?.reason}>
                          Not found
                        </span>
                      ) : (
                        <span className="text-ink">{formatValue(entry.value)}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <ConfidenceBadge score={entry?.confidence ?? (missing ? 0 : undefined)} />
                    </td>
                    <td className="px-4 py-2.5">
                      <EvidenceSources ids={entry?.evidenceIds ?? []} evidenceById={evidenceById} />
                    </td>
                    <td className="px-4 py-2.5">
                      {entry?.review && !isChanging ? (
                        <div className="flex flex-nowrap items-center gap-1.5">
                          <span className={`rounded px-2 py-0.5 text-[12.5px] font-medium ${REVIEW_BADGE[entry.review.status].tone}`}>
                            {REVIEW_BADGE[entry.review.status].label}
                          </span>
                          <button
                            type="button"
                            onClick={() => setChangingField(field.name)}
                            className="text-[12.5px] font-medium text-ink-muted hover:text-ink-strong hover:underline"
                          >
                            Change
                          </button>
                        </div>
                      ) : flagged || isChanging ? (
                        <div className="flex flex-nowrap items-center gap-1">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleReview(active, field.name, 'approved')}
                            className="rounded-md bg-notion-green-bg px-2 py-1 text-[12.5px] font-medium text-notion-green-fg hover:brightness-95 disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => {
                              setEditingField(field.name);
                              setEditDraft(entry?.value != null ? formatValue(entry.value) : '');
                            }}
                            className="rounded-md bg-notion-blue-bg px-2 py-1 text-[12.5px] font-medium text-notion-blue-fg hover:brightness-95 disabled:opacity-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleReview(active, field.name, 'rejected')}
                            className="rounded-md bg-notion-red-bg px-2 py-1 text-[12.5px] font-medium text-notion-red-fg hover:brightness-95 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-[12.5px] font-medium text-notion-green-fg">Auto-approved</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingField(field.name);
                              setEditDraft(entry?.value != null ? formatValue(entry.value) : '');
                            }}
                            className="text-[12.5px] font-medium text-ink-muted hover:text-ink-strong hover:underline"
                          >
                            Edit
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
