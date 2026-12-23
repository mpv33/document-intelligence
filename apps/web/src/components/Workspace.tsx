import { useEffect, useMemo, useState } from 'react';
import {
  apiPath,
  deleteDocument,
  getDocument,
  getDocumentResult,
  isOriginalAvailable,
  listDocuments,
  listJobs,
  originalFileUrl,
  reprocessDocument,
  retryJob,
  uploadDocument,
  verifyDocument,
  type IntegrityReport,
} from '../api';
import { formatBytes, formatDate, shortMime } from '../lib/format';
import { navigate, workspacePath, type WorkspaceRoute, type WorkspaceTab } from '../lib/router';
import { isPending, StatusTag } from '../lib/status';
import type { HealthState } from '../lib/useApiHealth';
import type { DocumentRecord, JobRecord, NormalizedDocument, ProcessingStatus } from '../types';
import { AiPanel } from './AiPanel';
import { AuditPanel } from './AuditPanel';
import { ApiStatus } from './Header';
import { AlertIcon, ChevronRightIcon, DocumentIcon, LogoMark, SearchIcon, SpinnerIcon, UploadIcon } from './icons';
import { ExtractedContent, JsonViewer, Overview } from './ResultViews';

const ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,.webp,.tif,.tiff,.gif';
const POLL_INTERVAL_MS = 800;

type StatusFilter = 'all' | 'ready' | 'processing' | 'issues';

const FILTERS: Array<{ id: StatusFilter; label: string; tone: string; match: (status: ProcessingStatus) => boolean }> = [
  { id: 'all', label: 'All', tone: 'text-brand', match: () => true },
  { id: 'ready', label: 'Ready', tone: 'text-notion-green-fg', match: (s) => s === 'completed' },
  { id: 'processing', label: 'Processing', tone: 'text-notion-orange-fg', match: (s) => isPending(s) },
  { id: 'issues', label: 'Issues', tone: 'text-notion-red-fg', match: (s) => s === 'failed' || s === 'partial' },
];

const ROW_STATUS: Record<ProcessingStatus, { label: string; tone: string }> = {
  queued: { label: 'Queued', tone: 'text-notion-orange-fg' },
  processing: { label: 'Processing', tone: 'text-notion-orange-fg' },
  completed: { label: 'Ready', tone: 'text-notion-green-fg' },
  partial: { label: 'Partial', tone: 'text-notion-red-fg' },
  failed: { label: 'Failed', tone: 'text-notion-red-fg' },
};

const TAB_GROUPS: Array<{ label: string; tabs: Array<{ id: WorkspaceTab; label: string }> }> = [
  {
    label: 'Extraction',
    tabs: [
      { id: 'overview', label: 'Overview' },
      { id: 'extracted', label: 'Extracted' },
    ],
  },
  {
    label: 'Intelligence',
    tabs: [
      { id: 'audit', label: 'Audit' },
      { id: 'ai', label: 'Ask AI' },
    ],
  },
  {
    label: 'System',
    tabs: [
      { id: 'jobs', label: 'Jobs' },
      { id: 'json', label: 'JSON' },
    ],
  },
];

function mimeTone(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'bg-notion-red-bg text-notion-red-fg';
  if (mimeType.includes('wordprocessingml')) return 'bg-notion-blue-bg text-notion-blue-fg';
  if (mimeType.startsWith('image/')) return 'bg-notion-purple-bg text-notion-purple-fg';
  return 'bg-notion-gray-bg text-notion-gray-fg';
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const buttonSecondary =
  'rounded-lg border border-surface-line bg-white px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-sidebar disabled:opacity-60';
const buttonPrimary =
  'rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-60';
const buttonVerify =
  'rounded-lg border border-notion-green-fg/40 bg-white px-2.5 py-1.5 text-xs font-medium text-notion-green-fg transition hover:bg-notion-green-bg disabled:opacity-60';
const buttonReprocess =
  'rounded-lg border border-notion-orange-fg/40 bg-white px-2.5 py-1.5 text-xs font-medium text-notion-orange-fg transition hover:bg-notion-orange-bg disabled:opacity-60';

export function Workspace({ route, health }: { route: WorkspaceRoute; health: HealthState }) {
  const maxSizeBytes = health.state === 'online' ? health.health.maxSizeBytes : undefined;
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<NormalizedDocument>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');

  const selectedId = route.documentId;
  const selected = documents.find((document) => document.id === selectedId);
  const selectedExists = Boolean(selected);
  const notFound = loaded && Boolean(selectedId) && !selected;

  useEffect(() => {
    document.title = selected ? `${selected.filename} · Workspace` : 'Workspace · Document Intelligence';
  }, [selected?.filename]);

  async function refreshList() {
    const next = await listDocuments();
    setDocuments(next);
    setLoaded(true);
    return next;
  }

  useEffect(() => {
    void refreshList().catch((err: unknown) => {
      setLoaded(true);
      setError(err instanceof Error ? err.message : 'Could not load documents.');
    });
  }, []);

  useEffect(() => {
    setResult(undefined);
    if (!selectedId || !selectedExists) return;

    let cancelled = false;
    const poll = async () => {
      try {
        const record = await getDocument(selectedId);
        if (cancelled) return;
        setDocuments((current) => current.map((item) => (item.id === record.id ? { ...item, ...record } : item)));
        if (isPending(record.status)) {
          window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
          return;
        }
        const nextResult = record.result ?? (await getDocumentResult(selectedId));
        if (!cancelled) setResult(nextResult);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load document.');
      }
    };

    void poll();
    return () => {
      cancelled = true;
    };
  }, [selectedId, selectedExists, refreshKey]);

  async function handleFiles(files: FileList | File[]) {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const record = await uploadDocument(file);
      await refreshList();
      navigate(workspacePath(record.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(document: DocumentRecord) {
    if (!window.confirm(`Delete “${document.filename}”? Its results and audit history are removed.`)) return;
    try {
      await deleteDocument(document.id);
      if (selectedId === document.id) navigate(workspacePath(), { replace: true });
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const match = FILTERS.find((f) => f.id === filter)!.match;
    return documents.filter((d) => match(d.status) && (!needle || d.filename.toLowerCase().includes(needle)));
  }, [documents, query, filter]);

  return (
    <div className="flex h-screen flex-col bg-surface-soft font-sans text-ink">
      <TopBar health={health} />

      <div className="flex min-h-0 flex-1">
        <aside
          className={`${selectedId ? 'hidden lg:flex' : 'flex'} w-full shrink-0 flex-col border-r border-surface-line bg-surface-sidebar lg:w-[300px]`}
        >
          <div className="space-y-2.5 border-b border-surface-line p-3">
            <DropZone variant="compact" busy={busy} onFiles={handleFiles} maxSizeBytes={maxSizeBytes} />
            <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-white px-2.5 py-1.5 focus-within:border-brand">
              <SearchIcon className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search documents"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-ink-strong placeholder:text-ink-ghost focus:outline-none"
              />
            </label>
            <div className="flex items-center justify-between gap-1 px-0.5">
              {FILTERS.map((f) => {
                const count = documents.filter((d) => f.match(d.status)).length;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    aria-pressed={filter === f.id}
                    className={`rounded-md px-1.5 py-1 text-xs transition hover:bg-white ${f.tone} ${
                      filter === f.id ? 'bg-white font-semibold shadow-card' : 'font-medium'
                    }`}
                  >
                    {f.label} <span className="font-semibold">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <nav aria-label="Documents" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
            {!loaded ? (
              <p className="flex items-center gap-2 px-2 py-3 text-[13px] text-ink-faint">
                <SpinnerIcon className="h-3.5 w-3.5" /> Loading documents…
              </p>
            ) : visible.length === 0 ? (
              <p className="px-2 py-3 text-[13px] text-ink-faint">
                {documents.length === 0 ? 'No documents yet. Upload one to start.' : 'No documents match.'}
              </p>
            ) : (
              visible.map((document) => (
                <DocumentRow key={document.id} document={document} active={document.id === selectedId} />
              ))
            )}
          </nav>

          <p className="border-t border-surface-line px-4 py-2 text-[11px] text-ink-faint">
            {documents.length} document{documents.length === 1 ? '' : 's'} ·{' '}
            {formatBytes(documents.reduce((sum, d) => sum + d.sizeBytes, 0))}
          </p>
        </aside>

        <main className={`${selectedId ? 'flex' : 'hidden lg:flex'} min-w-0 flex-1 flex-col`}>
          {error ? (
            <div className="flex items-start gap-3 border-b border-notion-red-bg bg-notion-red-bg px-5 py-2.5 text-sm text-notion-red-fg">
              <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="flex-1">{error}</p>
              <button type="button" onClick={() => setError(undefined)} className="text-xs font-medium hover:underline">
                Dismiss
              </button>
            </div>
          ) : null}

          {selected ? (
            <DocumentView
              key={selected.id}
              document={selected}
              otherDocuments={documents.filter((item) => item.id !== selected.id && item.status === 'completed')}
              result={result}
              tab={route.tab}
              onDelete={() => void handleDelete(selected)}
              onRefresh={() => {
                void refreshList();
                setRefreshKey((key) => key + 1);
              }}
            />
          ) : notFound ? (
            <NotFound />
          ) : selectedId ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-sm text-ink-muted">
              <SpinnerIcon className="h-4 w-4" /> Loading…
            </div>
          ) : (
            <Dashboard documents={documents} busy={busy} onFiles={handleFiles} maxSizeBytes={maxSizeBytes} />
          )}
        </main>
      </div>
    </div>
  );
}

function TopBar({ health }: { health: HealthState }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-surface-line bg-white px-4">
      <a href="/" className="flex items-center gap-2" title="Back to home">
        <LogoMark className="h-6 w-6" />
        <span className="hidden text-sm font-semibold tracking-tight text-ink-strong sm:inline">Document Intelligence</span>
      </a>

      <div className="ml-auto flex shrink-0 items-center gap-4">
        <span className="hidden md:inline-flex">
          <ApiStatus health={health} />
        </span>
        <a href={apiPath('/docs')} target="_blank" rel="noreferrer" className="hidden text-xs text-ink-muted hover:text-ink-strong sm:inline">
          API docs
        </a>
        <a href="/" className="text-xs text-ink-muted hover:text-ink-strong">
          Home
        </a>
      </div>
    </header>
  );
}

function DocumentRow({ document, active }: { document: DocumentRecord; active: boolean }) {
  return (
    <a
      href={workspacePath(document.id)}
      aria-current={active ? 'page' : undefined}
      className={`group block rounded-lg border-2 px-3 py-2 transition ${
        active ? 'border-brand bg-white shadow-card' : 'border-transparent hover:bg-surface-hover/80'
      }`}
    >
      <span className={`block truncate text-[13px] ${active ? 'font-semibold text-ink-strong' : 'text-ink'}`}>{document.filename}</span>
      <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-faint">
        <span className={`font-medium ${ROW_STATUS[document.status].tone}`}>● {ROW_STATUS[document.status].label}</span>
        <span>
          · {shortMime(document.mimeType)} · {formatBytes(document.sizeBytes)} · {shortDate(document.updatedAt)}
        </span>
      </span>
    </a>
  );
}

function DropZone({
  variant,
  busy,
  onFiles,
  maxSizeBytes,
}: {
  variant: 'compact' | 'large';
  busy: boolean;
  onFiles: (files: FileList) => void;
  maxSizeBytes?: number;
}) {
  const [dragOver, setDragOver] = useState(false);
  const limit = maxSizeBytes ? formatBytes(maxSizeBytes) : '5 MB';

  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        onFiles(event.dataTransfer.files);
      }}
      className={`block cursor-pointer transition ${
        variant === 'large'
          ? `rounded-xl border border-dashed px-8 py-12 text-center ${dragOver ? 'border-brand bg-brand-soft' : 'border-ink-ghost/70 bg-white hover:border-brand/60'}`
          : `rounded-lg px-3 py-2.5 text-white shadow-sm ${dragOver ? 'bg-brand-hover ring-2 ring-brand/40' : 'bg-brand hover:bg-brand-hover'}`
      }`}
    >
      <input
        type="file"
        className="sr-only"
        accept={ACCEPT}
        disabled={busy}
        onChange={(event) => {
          if (event.target.files) {
            onFiles(event.target.files);
            event.target.value = '';
          }
        }}
      />
      {variant === 'large' ? (
        <>
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#2383e2] to-[#6a5bd6] text-white shadow-sm">
            {busy ? <SpinnerIcon className="h-5 w-5" /> : <UploadIcon className="h-5 w-5" />}
          </span>
          <p className="mt-4 text-base font-semibold text-ink-strong">{busy ? 'Uploading…' : 'Drop a document here'}</p>
          <p className="mt-1 text-sm text-ink-muted">
            or <span className="font-medium text-brand">browse files</span> · PDF, DOCX, or images up to {limit}
          </p>
        </>
      ) : (
        <span className="flex items-center gap-2 text-[13px] font-semibold">
          {busy ? <SpinnerIcon className="h-3.5 w-3.5" /> : <span className="text-base leading-none">+</span>}
          {busy ? 'Uploading…' : 'Upload document'}
          <span className="ml-auto text-[11px] font-normal text-white/80">Max {limit}</span>
        </span>
      )}
    </label>
  );
}

function Dashboard({
  documents,
  busy,
  onFiles,
  maxSizeBytes,
}: {
  documents: DocumentRecord[];
  busy: boolean;
  onFiles: (files: FileList) => void;
  maxSizeBytes?: number;
}) {
  const stats = FILTERS.map((f) => ({ ...f, count: documents.filter((d) => f.match(d.status)).length }));
  const tone: Record<StatusFilter, string> = {
    all: 'text-ink-strong',
    ready: 'text-notion-green-fg',
    processing: 'text-notion-blue-fg',
    issues: 'text-notion-red-fg',
  };
  const recent = [...documents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-8 px-6 py-10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-strong">Workspace</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Upload documents, review extracted data, run audits, and ask questions with cited answers.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.id} className="rounded-xl border border-surface-line bg-white px-4 py-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">{s.id === 'all' ? 'Documents' : s.label}</p>
              <p className={`mt-1 text-2xl font-bold ${tone[s.id]}`}>{s.count}</p>
            </div>
          ))}
        </div>

        <DropZone variant="large" busy={busy} onFiles={onFiles} maxSizeBytes={maxSizeBytes} />

        {recent.length ? (
          <section>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-faint">Recent documents</p>
            <div className="divide-y divide-surface-line overflow-hidden rounded-xl border border-surface-line bg-white">
              {recent.map((document) => (
                <a
                  key={document.id}
                  href={workspacePath(document.id)}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm transition hover:bg-surface-soft"
                >
                  <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${mimeTone(document.mimeType)}`}>
                    <DocumentIcon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink-strong">{document.filename}</span>
                  <span className="hidden text-xs text-ink-faint sm:inline">
                    {shortMime(document.mimeType)} · {formatBytes(document.sizeBytes)}
                  </span>
                  <StatusTag status={document.status} />
                  <span className="hidden w-28 text-right text-xs text-ink-faint md:inline">{formatDate(document.updatedAt)}</span>
                </a>
              ))}
            </div>
          </section>
        ) : null}

        <section className="grid gap-3 md:grid-cols-3">
          {[
            { title: 'Extract', body: 'Pages, text, tables, and evidence with page locations, from PDFs, Word files, and scans.' },
            { title: 'Audit', body: 'Define the fields you need and the checks they must pass. Get a pass/fail report with evidence.' },
            { title: 'Ask AI', body: 'Summaries, extraction, and Q&A. Every answer cites the evidence it used.' },
          ].map((card) => (
            <div key={card.title} className="rounded-xl border border-surface-line bg-white p-4">
              <p className="text-sm font-semibold text-ink-strong">{card.title}</p>
              <p className="mt-1 text-xs leading-5 text-ink-muted">{card.body}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <AlertIcon className="h-6 w-6 text-ink-faint" />
      <p className="text-base font-semibold text-ink-strong">Document not found</p>
      <p className="max-w-sm text-sm text-ink-muted">It may have been deleted, or the link is wrong.</p>
      <a href="/workspace" className={buttonPrimary}>
        Back to workspace
      </a>
    </div>
  );
}

type CheckState =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'done'; report: IntegrityReport }
  | { state: 'error'; message: string };

function DocumentView({
  document,
  otherDocuments,
  result,
  tab,
  onDelete,
  onRefresh,
}: {
  document: DocumentRecord;
  otherDocuments: DocumentRecord[];
  result?: NormalizedDocument;
  tab: WorkspaceTab;
  onDelete: () => void;
  onRefresh: () => void;
}) {
  const [available, setAvailable] = useState<boolean>();
  const [check, setCheck] = useState<CheckState>({ state: 'idle' });
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    void isOriginalAvailable(document.id)
      .then((ok) => {
        if (!cancelled) setAvailable(ok);
      })
      .catch(() => {
        if (!cancelled) setAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [document.id]);

  useEffect(() => {
    let cancelled = false;
    void listJobs(document.id)
      .then((items) => {
        if (!cancelled) setJobs(items);
      })
      .catch(() => {
        if (!cancelled) setJobs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [document.id, document.status, result]);

  async function handleVerify() {
    setCheck({ state: 'checking' });
    try {
      setCheck({ state: 'done', report: await verifyDocument(document.id) });
    } catch (err) {
      setCheck({ state: 'error', message: err instanceof Error ? err.message : 'Verification failed.' });
    }
  }

  async function runAction(action: () => Promise<unknown>, failure: string) {
    setActionBusy(true);
    setActionError(undefined);
    try {
      await action();
      setJobs(await listJobs(document.id));
      onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : failure);
    } finally {
      setActionBusy(false);
    }
  }

  const counts: Partial<Record<WorkspaceTab, number>> = {
    ...(jobs.length > 0 ? { jobs: jobs.length } : {}),
  };
  const meta = [
    shortMime(document.mimeType),
    formatBytes(document.sizeBytes),
    result ? `${result.pages.length} page${result.pages.length === 1 ? '' : 's'}` : undefined,
    `Updated ${formatDate(document.updatedAt)}`,
  ].filter(Boolean);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-surface-line bg-white px-6 pt-3">
        <nav aria-label="Breadcrumb" className="mb-2.5 flex items-center gap-1.5 text-xs text-ink-muted">
          <a href="/workspace" className="hover:text-ink-strong">
            Workspace
          </a>
          <ChevronRightIcon className="h-3 w-3 shrink-0 text-ink-ghost" />
          <span className="min-w-0 truncate font-medium text-ink-strong">{document.filename}</span>
        </nav>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${mimeTone(document.mimeType)}`}>
              {shortMime(document.mimeType).slice(0, 4)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold tracking-tight text-ink-strong" title={document.filename}>
                  {document.filename}
                </h1>
                <StatusTag status={document.status} />
              </div>
              <p className="mt-0.5 truncate text-xs text-ink-muted">
                {result?.metadata.title && result.metadata.title !== document.filename ? `${result.metadata.title} · ` : ''}
                {meta.join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {available ? (
              <>
                <a href={originalFileUrl(document.id)} target="_blank" rel="noreferrer" className={buttonPrimary}>
                  Open original
                </a>
                <a href={originalFileUrl(document.id, true)} className={buttonSecondary}>
                  Download
                </a>
                <button type="button" onClick={() => void handleVerify()} disabled={check.state === 'checking'} className={buttonVerify}>
                  {check.state === 'checking' ? 'Verifying…' : 'Verify'}
                </button>
                <button
                  type="button"
                  onClick={() => void runAction(() => reprocessDocument(document.id), 'Reprocess failed.')}
                  disabled={actionBusy || isPending(document.status)}
                  className={buttonReprocess}
                >
                  {actionBusy ? 'Queueing…' : 'Reprocess'}
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={onDelete}
              title="Delete document"
              className="rounded-lg border border-notion-red-fg/40 bg-white px-2.5 py-1.5 text-xs font-medium text-notion-red-fg transition hover:bg-notion-red-bg"
            >
              Delete
            </button>
          </div>
        </div>

        <div className="mt-2 space-y-1.5 empty:hidden">
          {available === false ? (
            <p className="text-[11px] text-[#89632a]">Original not stored. Re-upload to enable preview and verification.</p>
          ) : null}
          {check.state === 'done' ? (
            <p
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                check.report.valid ? 'bg-notion-green-bg text-notion-green-fg' : 'bg-notion-red-bg text-notion-red-fg'
              }`}
            >
              {check.report.valid
                ? `Verified · SHA-256 ${check.report.sha256.slice(0, 16)}… (${formatBytes(check.report.sizeBytes)})`
                : 'Mismatch · Stored file does not match the processed checksum.'}
            </p>
          ) : null}
          {check.state === 'error' ? <p className="rounded-lg bg-notion-red-bg px-2.5 py-1.5 text-xs text-notion-red-fg">{check.message}</p> : null}
          {actionError ? <p className="rounded-lg bg-notion-red-bg px-2.5 py-1.5 text-xs text-notion-red-fg">{actionError}</p> : null}
        </div>

        <nav aria-label="Document views" className="mt-3 flex items-end gap-3 overflow-x-auto">
          {TAB_GROUPS.map((group, groupIndex) => (
            <div
              key={group.label}
              title={group.label}
              className={`flex shrink-0 items-end gap-0.5 ${groupIndex > 0 ? 'border-l border-surface-line pl-3' : ''}`}
            >
              <span className="mb-2.5 mr-1.5 hidden text-[10px] font-semibold uppercase tracking-wide text-ink-ghost 2xl:inline">{group.label}</span>
              {group.tabs.map((item) => {
                const active = tab === item.id;
                const disabled = !result && item.id !== 'jobs';
                return (
                  <a
                    key={item.id}
                    href={workspacePath(document.id, item.id)}
                    aria-current={active ? 'page' : undefined}
                    aria-disabled={disabled || undefined}
                    onClick={(e) => {
                      if (disabled) {
                        e.preventDefault();
                        return;
                      }
                      e.preventDefault();
                      navigate(workspacePath(document.id, item.id), { replace: true });
                    }}
                    className={`flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-[13px] transition ${
                      active
                        ? 'border-brand font-semibold text-ink-strong'
                        : disabled
                          ? 'cursor-not-allowed border-transparent text-ink-ghost'
                          : 'border-transparent text-ink-muted hover:text-ink-strong'
                    }`}
                  >
                    {group.label === 'Intelligence' ? <span className="h-1.5 w-1.5 rounded-full bg-gradient-to-r from-[#2383e2] to-[#6a5bd6]" /> : null}
                    {item.label}
                    {counts[item.id] !== undefined ? (
                      <span
                        className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-notion-blue-bg text-notion-blue-fg' : 'bg-surface-sidebar text-ink-muted'}`}
                      >
                        {counts[item.id]}
                      </span>
                    ) : null}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
      </header>

      {tab === 'ai' && result ? (
        <AiPanel documentId={document.id} otherDocuments={otherDocuments} result={result} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="w-full px-6 py-6 lg:px-8">
            {tab === 'jobs' ? (
              <JobsView jobs={jobs} busy={actionBusy} onRetry={(id) => void runAction(() => retryJob(id), 'Retry failed.')} />
            ) : !result ? (
              <div className="flex items-center gap-3 rounded-xl bg-notion-blue-bg/60 px-4 py-3.5 text-sm text-notion-blue-fg">
                <SpinnerIcon className="h-4 w-4" />
                {isPending(document.status)
                  ? 'Processing your document. Scanned pages take a little longer because of OCR.'
                  : 'Loading result…'}
              </div>
            ) : (
              <>
                {tab === 'overview' ? <Overview result={result} /> : null}
                {tab === 'extracted' ? <ExtractedContent result={result} /> : null}
                {tab === 'audit' ? <AuditPanel documentId={document.id} result={result} /> : null}
                {tab === 'json' ? <JsonViewer data={result} filename={document.filename} /> : null}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const JOB_BADGE: Record<JobRecord['status'], string> = {
  queued: 'bg-notion-yellow-bg text-[#89632a]',
  running: 'bg-notion-blue-bg text-notion-blue-fg',
  succeeded: 'bg-notion-green-bg text-notion-green-fg',
  failed: 'bg-notion-red-bg text-notion-red-fg',
};

function JobsView({ jobs, busy, onRetry }: { jobs: JobRecord[]; busy: boolean; onRetry: (jobId: string) => void }) {
  if (jobs.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-surface-line px-4 py-8 text-center text-sm text-ink-muted">
        No processing jobs recorded for this document.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {jobs.map((job) => (
        <div key={job.id} className="rounded-xl border border-surface-line bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${JOB_BADGE[job.status]}`}>{job.status}</span>
              <span className="font-mono text-xs text-ink-muted">{job.id}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-ink-muted">
                Attempt {job.attempts} / {job.maxAttempts}
              </span>
              {job.status === 'failed' ? (
                <button type="button" onClick={() => onRetry(job.id)} disabled={busy} className={buttonPrimary}>
                  Retry
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-faint">
            <span>Created {formatDate(job.createdAt)}</span>
            {job.completedAt ? <span>Completed {formatDate(job.completedAt)}</span> : null}
          </div>

          {job.lastError ? (
            <p className="mt-2 rounded-lg bg-notion-red-bg px-2.5 py-1.5 text-xs text-notion-red-fg">
              <span className="font-mono font-semibold">{job.lastError.code}</span>: {job.lastError.message}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
