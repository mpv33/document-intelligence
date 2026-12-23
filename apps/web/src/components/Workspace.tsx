import { useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { useAuthSession } from '../lib/auth';
import { formatBytes, formatDate, shortMime } from '../lib/format';
import { navigate, workspacePath, type WorkspaceRoute, type WorkspaceTab } from '../lib/router';
import { isPending, StatusTag } from '../lib/status';
import type { HealthState } from '../lib/useApiHealth';
import { getPlatformAdminOverview } from '../developerApi';
import type {
  AuthSession,
  DocumentRecord,
  JobRecord,
  NormalizedDocument,
  PlatformAdminOverview,
  ProcessingStatus,
} from '../types';
import { AgentPanel } from './AgentPanel';
import { AiPanel } from './AiPanel';
import { AuditPanel } from './AuditPanel';
import { AuthGate } from './AuthGate';
import { Header } from './Header';
import { AlertIcon, ChevronRightIcon, DocumentIcon, SearchIcon, SpinnerIcon, UploadIcon } from './icons';
import { ExtractedContent, JsonViewer, Overview } from './ResultViews';

const ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,.webp,.tif,.tiff,.gif';
const ALL_ORGS = '__all__';
const UNASSIGNED = '__unassigned__';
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
      { id: 'agents', label: 'Agents' },
      { id: 'ai', label: 'Ask AI' },
    ],
  },
  {
    label: 'Details',
    tabs: [
      { id: 'jobs', label: 'Activity' },
      { id: 'json', label: 'Raw data' },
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

interface MoreMenuItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
}

function MoreMenu({ items }: { items: MoreMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.document.addEventListener('mousedown', onPointer);
    window.document.addEventListener('keydown', onKey);
    return () => {
      window.document.removeEventListener('mousedown', onPointer);
      window.document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More actions"
        onClick={() => setOpen((v) => !v)}
        className={buttonSecondary}
      >
        More
        <span aria-hidden className="ml-1 text-ink-faint">▾</span>
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-xl border border-surface-line bg-white p-1.5 shadow-window">
          {items.map((item, index) => (
            <div key={item.label}>
              {item.danger && index > 0 ? <div className="my-1 border-t border-surface-line" /> : null}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={`block w-full rounded-lg px-3 py-2 text-left text-[13px] transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  item.danger ? 'text-notion-red-fg hover:bg-notion-red-bg' : 'text-ink hover:bg-surface-hover'
                }`}
              >
                {item.label}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Workspace({ route, health }: { route: WorkspaceRoute; health: HealthState }) {
  const { session, setSession, loading, logout } = useAuthSession();

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-canvas font-sans text-ink">
        <Header health={health} />
        <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-sm text-ink-muted">
          Checking session…
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-surface-canvas font-sans text-ink">
        <Header health={health} />
        <AuthGate
          title="Your document workspace"
          subtitle="Upload documents, review extracted data, run audits, and get cited answers. Everything stays private to your organization."
          onAuthenticated={setSession}
        />
      </div>
    );
  }

  return <WorkspaceInner route={route} health={health} session={session} onLogout={logout} />;
}

function WorkspaceInner({
  route,
  health,
  session,
  onLogout,
}: {
  route: WorkspaceRoute;
  health: HealthState;
  session: AuthSession;
  onLogout: () => Promise<void>;
}) {
  const maxSizeBytes = health.state === 'online' ? health.health.maxSizeBytes : undefined;
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [result, setResult] = useState<NormalizedDocument>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const isSuperAdmin = Boolean(session.isSuperAdmin);
  const [platform, setPlatform] = useState<PlatformAdminOverview>();
  const [orgFilter, setOrgFilter] = useState<string>(ALL_ORGS);

  useEffect(() => {
    if (!isSuperAdmin) return;
    void getPlatformAdminOverview()
      .then(setPlatform)
      .catch(() => setPlatform(undefined));
  }, [isSuperAdmin]);

  const orgNames = useMemo(() => new Map((platform?.organizations ?? []).map((o) => [o.id, o.name])), [platform]);
  const orgLabel = (doc: DocumentRecord) => (doc.orgId ? (orgNames.get(doc.orgId) ?? 'Unknown organization') : 'Unassigned');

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

  const scoped = useMemo(
    () =>
      !isSuperAdmin || orgFilter === ALL_ORGS
        ? documents
        : documents.filter((d) => (orgFilter === UNASSIGNED ? !d.orgId : d.orgId === orgFilter)),
    [documents, isSuperAdmin, orgFilter],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const match = FILTERS.find((f) => f.id === filter)!.match;
    return scoped.filter((d) => match(d.status) && (!needle || d.filename.toLowerCase().includes(needle)));
  }, [scoped, query, filter]);

  return (
    <div className="flex h-screen flex-col bg-surface-soft font-sans text-ink">
      <Header health={health} account={{ session, onLogout: () => void onLogout() }} />

      <div className="flex min-h-0 flex-1">
        <aside
          className={`${selectedId ? 'hidden lg:flex' : 'flex'} w-full shrink-0 flex-col border-r border-surface-line bg-surface-sidebar lg:w-[300px]`}
        >
          <div className="space-y-2.5 border-b border-surface-line p-3">
            {isSuperAdmin ? (
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Organization</span>
                <select
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="w-full rounded-lg border border-surface-line bg-white px-2.5 py-1.5 text-[13px] text-ink-strong focus:border-brand focus:outline-none"
                >
                  <option value={ALL_ORGS}>All organizations ({documents.length})</option>
                  {(platform?.organizations ?? []).map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({documents.filter((d) => d.orgId === o.id).length})
                    </option>
                  ))}
                  <option value={UNASSIGNED}>Unassigned ({documents.filter((d) => !d.orgId).length})</option>
                </select>
              </label>
            ) : null}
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
                const count = scoped.filter((d) => f.match(d.status)).length;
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
                {scoped.length === 0 ? 'No documents yet. Upload one to start.' : 'No documents match.'}
              </p>
            ) : (
              visible.map((document) => (
                <DocumentRow
                  key={document.id}
                  document={document}
                  active={document.id === selectedId}
                  orgName={isSuperAdmin ? orgLabel(document) : undefined}
                />
              ))
            )}
          </nav>

          <p className="border-t border-surface-line px-4 py-2 text-[11px] text-ink-faint">
            {scoped.length} document{scoped.length === 1 ? '' : 's'} ·{' '}
            {formatBytes(scoped.reduce((sum, d) => sum + d.sizeBytes, 0))}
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
              ownerLabel={isSuperAdmin ? orgLabel(selected) : undefined}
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
            <Dashboard
              session={session}
              platform={platform}
              documents={scoped}
              busy={busy}
              onFiles={handleFiles}
              maxSizeBytes={maxSizeBytes}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function DocumentRow({ document, active, orgName }: { document: DocumentRecord; active: boolean; orgName?: string }) {
  return (
    <a
      href={workspacePath(document.id)}
      aria-current={active ? 'page' : undefined}
      className={`group block rounded-lg border-2 px-3 py-2 transition ${
        active ? 'border-brand bg-white shadow-card' : 'border-transparent hover:bg-surface-hover/80'
      }`}
    >
      <span className={`block truncate text-[13px] ${active ? 'font-semibold text-ink-strong' : 'text-ink'}`}>{document.filename}</span>
      {orgName ? <span className="block truncate text-[11px] font-medium text-notion-purple-fg">{orgName}</span> : null}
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
  session,
  platform,
  documents,
  busy,
  onFiles,
  maxSizeBytes,
}: {
  session: AuthSession;
  platform?: PlatformAdminOverview;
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
          <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{session.org.name}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-strong">
            {session.isSuperAdmin ? 'Platform documents' : `Welcome${documents.length ? ' back' : ''}, ${session.user.name.split(/\s+/)[0]}`}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {session.isSuperAdmin
              ? 'You are viewing documents from every organization. Use the organization filter to focus on one tenant.'
              : documents.length
                ? 'Pick up where you left off, or upload a new document.'
                : 'Upload your first document to extract its data, run audits, and ask questions with cited answers.'}
          </p>
        </div>

        {session.isSuperAdmin && platform ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-notion-purple-fg/20 bg-notion-purple-bg/60 px-4 py-3 text-sm">
            <span className="font-semibold text-notion-purple-fg">Platform</span>
            <span className="text-ink-muted">
              <strong className="text-ink-strong">{platform.totals.organizations}</strong> organizations
            </span>
            <span className="text-ink-muted">
              <strong className="text-ink-strong">{platform.totals.users}</strong> users
            </span>
            <span className="text-ink-muted">
              <strong className="text-ink-strong">{platform.totals.requests.toLocaleString()}</strong> API requests (30 days)
            </span>
            <a href="/developer#platform" className="ml-auto font-medium text-notion-purple-fg hover:underline">
              Open platform overview →
            </a>
          </div>
        ) : null}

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
  ownerLabel,
  otherDocuments,
  result,
  tab,
  onDelete,
  onRefresh,
}: {
  document: DocumentRecord;
  ownerLabel?: string;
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
    ownerLabel,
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
              </>
            ) : null}
            <MoreMenu
              items={[
                ...(available
                  ? [
                      {
                        label: check.state === 'checking' ? 'Checking integrity…' : 'Check file integrity',
                        disabled: check.state === 'checking',
                        onSelect: () => void handleVerify(),
                      },
                      {
                        label: actionBusy ? 'Starting…' : 'Process again',
                        disabled: actionBusy || isPending(document.status),
                        onSelect: () => void runAction(() => reprocessDocument(document.id), 'Could not start processing.'),
                      },
                    ]
                  : []),
                { label: 'Delete document', danger: true, onSelect: onDelete },
              ]}
            />
          </div>
        </div>

        <div className="mt-2 space-y-1.5 empty:hidden">
          {available === false ? (
            <p className="text-[11px] text-[#89632a]">The original file isn&apos;t available. Upload it again to preview or download it.</p>
          ) : null}
          {check.state === 'done' ? (
            <p
              title={check.report.valid ? `SHA-256 ${check.report.sha256}` : undefined}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                check.report.valid ? 'bg-notion-green-bg text-notion-green-fg' : 'bg-notion-red-bg text-notion-red-fg'
              }`}
            >
              {check.report.valid
                ? `File integrity verified. The stored file matches the original upload (${formatBytes(check.report.sizeBytes)}).`
                : 'Integrity check failed. The stored file no longer matches the original upload.'}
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
                {tab === 'agents' ? <AgentPanel documentId={document.id} /> : null}
                {tab === 'json' ? <JsonViewer data={result} filename={document.filename} /> : null}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const JOB_STATUS: Record<JobRecord['status'], { label: string; tone: string }> = {
  queued: { label: 'Waiting', tone: 'bg-notion-yellow-bg text-[#89632a]' },
  running: { label: 'Processing', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
  succeeded: { label: 'Completed', tone: 'bg-notion-green-bg text-notion-green-fg' },
  failed: { label: 'Failed', tone: 'bg-notion-red-bg text-notion-red-fg' },
};

function JobsView({ jobs, busy, onRetry }: { jobs: JobRecord[]; busy: boolean; onRetry: (jobId: string) => void }) {
  if (jobs.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-surface-line px-4 py-8 text-center text-sm text-ink-muted">
        No processing activity yet for this document.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-muted">Each time this document is processed, a run appears here. Failed runs can be retried.</p>
      {jobs.map((job, index) => {
        const status = JOB_STATUS[job.status];
        return (
          <div key={job.id} className="rounded-xl border border-surface-line bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-semibold text-ink-strong">Processing run #{jobs.length - index}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.tone}`}>{status.label}</span>
              </div>
              <div className="flex items-center gap-2">
                {job.attempts > 1 ? (
                  <span className="text-xs text-ink-muted">
                    {job.attempts} of {job.maxAttempts} attempts
                  </span>
                ) : null}
                {job.status === 'failed' ? (
                  <button type="button" onClick={() => onRetry(job.id)} disabled={busy} className={buttonPrimary}>
                    Try again
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-faint">
              <span>Started {formatDate(job.createdAt)}</span>
              {job.completedAt ? <span>Finished {formatDate(job.completedAt)}</span> : null}
            </div>

            {job.lastError ? (
              <p className="mt-2 rounded-lg bg-notion-red-bg px-2.5 py-1.5 text-xs text-notion-red-fg" title={job.lastError.code}>
                {job.lastError.message}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
