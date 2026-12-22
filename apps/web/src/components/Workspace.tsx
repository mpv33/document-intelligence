import { useEffect, useMemo, useState } from 'react';
import {
  deleteDocument,
  getDocument,
  getDocumentResult,
  isOriginalAvailable,
  listDocuments,
  originalFileUrl,
  uploadDocument,
  verifyDocument,
  type IntegrityReport,
} from '../api';
import { formatBytes, formatDate, shortMime } from '../lib/format';
import { isPending, StatusDot, StatusTag } from '../lib/status';
import type { DocumentRecord, NormalizedDocument } from '../types';
import {
  AlertIcon,
  DocumentIcon,
  LinkIcon,
  SpinnerIcon,
  TrashIcon,
  UploadIcon,
} from './icons';
import { CodeBlock, Evidence, JsonViewer, Overview, Pages, Tables } from './ResultViews';
import { SectionHeading } from './Section';

type Tab = 'overview' | 'pages' | 'text' | 'tables' | 'evidence' | 'json';

const ACCEPT = '.pdf,.docx,.png,.jpg,.jpeg,.webp,.tif,.tiff,.gif';
const POLL_INTERVAL_MS = 800;

function mimeBadgeTone(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'bg-notion-red-bg text-notion-red-fg';
  if (mimeType.includes('wordprocessingml')) return 'bg-notion-blue-bg text-notion-blue-fg';
  if (mimeType.startsWith('image/')) return 'bg-notion-purple-bg text-notion-purple-fg';
  return 'bg-notion-gray-bg text-notion-gray-fg';
}

function mimeIconColor(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'text-notion-red-fg';
  if (mimeType.includes('wordprocessingml')) return 'text-notion-blue-fg';
  if (mimeType.startsWith('image/')) return 'text-notion-purple-fg';
  return 'text-ink-faint';
}

export function Workspace({ maxSizeBytes }: { maxSizeBytes?: number }) {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [result, setResult] = useState<NormalizedDocument>();
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const selected = useMemo(
    () => documents.find((document) => document.id === selectedId),
    [documents, selectedId],
  );

  async function refreshList() {
    const next = await listDocuments();
    setDocuments(next);
    return next;
  }

  useEffect(() => {
    void refreshList().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not load documents.');
    });
  }, []);

  useEffect(() => {
    setResult(undefined);
    if (!selectedId) return;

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
  }, [selectedId]);

  async function handleFiles(files: FileList | File[]) {
    const file = files[0];
    if (!file) return;
    setBusy(true);
    setError(undefined);
    try {
      const record = await uploadDocument(file);
      await refreshList();
      setSelectedId(record.id);
      setTab('overview');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteDocument(id);
      if (selectedId === id) setSelectedId(undefined);
      await refreshList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  return (
    <section
      id="workspace"
      className="relative scroll-mt-14 overflow-hidden bg-gradient-to-b from-notion-blue-bg/70 via-notion-purple-bg/50 to-white py-24"
    >
      <div className="relative mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="Workspace"
          tone="bg-notion-orange-bg text-notion-orange-fg"
          title="Try it on your own documents."
          description="Upload a file and watch it run. Results are saved."
        />

        {error ? (
          <div className="mx-auto mt-8 flex max-w-3xl items-start gap-3 rounded-xl bg-notion-red-bg px-4 py-3 text-sm text-notion-red-fg">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1">{error}</p>
            <button type="button" onClick={() => setError(undefined)} className="text-xs font-medium hover:underline">
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="mt-12 overflow-hidden rounded-2xl border border-surface-line bg-white shadow-window">
          <div className="flex items-center justify-between gap-3 border-b border-surface-line bg-gradient-to-r from-surface-soft via-white to-notion-blue-bg/30 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#ff5f57]" />
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#febc2e]" />
              <span className="h-3 w-3 shrink-0 rounded-full bg-[#28c840]" />
              <p className="ml-3 truncate text-xs text-ink-faint">
                Workspace
                {selected ? (
                  <>
                    {' / '}
                    <span className="font-medium text-ink">{selected.filename}</span>
                  </>
                ) : null}
              </p>
            </div>
            {selected ? <StatusTag status={selected.status} /> : null}
          </div>

          <div className="grid min-h-[640px] lg:grid-cols-[270px_minmax(0,1fr)]">
            <aside className="border-b border-surface-line bg-surface-sidebar p-3.5 lg:border-b-0 lg:border-r">
              <DropZone variant="compact" busy={busy} onFiles={handleFiles} maxSizeBytes={maxSizeBytes} />

              <div className="mt-5 flex items-center justify-between px-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Documents</p>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-ink-muted shadow-card">
                  {documents.length}
                </span>
              </div>

              <div className="mt-2 max-h-[220px] space-y-1 overflow-y-auto lg:max-h-[520px]">
                {documents.length === 0 ? (
                  <p className="px-2 py-2 text-[13px] text-ink-faint">No documents yet.</p>
                ) : (
                  documents.map((document) => (
                    <button
                      key={document.id}
                      type="button"
                      onClick={() => setSelectedId(document.id)}
                      className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
                        selectedId === document.id
                          ? 'bg-white font-medium text-ink-strong shadow-card'
                          : 'text-ink hover:bg-surface-hover/80'
                      }`}
                    >
                      <DocumentIcon className={`h-4 w-4 shrink-0 ${mimeIconColor(document.mimeType)}`} />
                      <span className="truncate">{document.filename}</span>
                      <span className="ml-auto">
                        <StatusDot status={document.status} />
                      </span>
                    </button>
                  ))
                )}
              </div>
            </aside>

            <div className="min-w-0 px-6 py-8 md:px-10 lg:px-12">
              {!selected ? (
                <EmptyState busy={busy} onFiles={handleFiles} maxSizeBytes={maxSizeBytes} />
              ) : (
                <DocumentPage
                  document={selected}
                  result={result}
                  tab={tab}
                  onTab={setTab}
                  onDelete={() => void handleDelete(selected.id)}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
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
  const limit = maxSizeBytes ? formatBytes(maxSizeBytes) : '25 MB';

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
      className={`block cursor-pointer rounded-xl border border-dashed transition ${
        dragOver ? 'border-brand bg-brand-soft' : 'border-ink-ghost/70 bg-white hover:border-brand/60'
      } ${variant === 'large' ? 'px-8 py-14 text-center' : 'px-3 py-2.5 shadow-card'}`}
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
          <p className="mt-5 text-lg font-semibold text-ink-strong">{busy ? 'Uploading…' : 'Drop a document here'}</p>
          <p className="mt-1.5 text-sm text-ink-muted">
            or <span className="font-medium text-brand">browse files</span> · PDF, DOCX, or images up to {limit}.
          </p>
        </>
      ) : (
        <span className="flex items-center gap-2 text-[13px] font-medium text-ink-strong">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-[#2383e2] to-[#6a5bd6] text-white">
            {busy ? <SpinnerIcon className="h-3.5 w-3.5" /> : <UploadIcon className="h-3.5 w-3.5" />}
          </span>
          {busy ? 'Uploading…' : 'New document'}
          <span className="ml-auto text-[11px] font-normal text-ink-faint">{limit}</span>
        </span>
      )}
    </label>
  );
}

function EmptyState({
  busy,
  onFiles,
  maxSizeBytes,
}: {
  busy: boolean;
  onFiles: (files: FileList) => void;
  maxSizeBytes?: number;
}) {
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col justify-center">
      <h3 className="text-3xl font-bold tracking-tight text-ink-strong">Ready for your document</h3>
      <p className="mt-2 text-[15px] text-ink-muted">
        Pick a file from the sidebar, or upload a new one to inspect pages, text, tables, evidence, and JSON.
      </p>
      <div className="mt-8">
        <DropZone variant="large" busy={busy} onFiles={onFiles} maxSizeBytes={maxSizeBytes} />
      </div>
    </div>
  );
}

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'pages', label: 'Pages' },
  { id: 'text', label: 'Text' },
  { id: 'tables', label: 'Tables' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'json', label: 'JSON' },
];

type CheckState =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'done'; report: IntegrityReport }
  | { state: 'error'; message: string };

function DocumentPage({
  document,
  result,
  tab,
  onTab,
  onDelete,
}: {
  document: DocumentRecord;
  result?: NormalizedDocument;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onDelete: () => void;
}) {
  const [available, setAvailable] = useState<boolean>();
  const [check, setCheck] = useState<CheckState>({ state: 'idle' });

  useEffect(() => {
    let cancelled = false;
    setAvailable(undefined);
    setCheck({ state: 'idle' });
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

  async function handleVerify() {
    setCheck({ state: 'checking' });
    try {
      setCheck({ state: 'done', report: await verifyDocument(document.id) });
    } catch (err) {
      setCheck({ state: 'error', message: err instanceof Error ? err.message : 'Verification failed.' });
    }
  }

  const fileUrl = new URL(originalFileUrl(document.id), window.location.href).href;
  const counts: Partial<Record<Tab, number>> = result
    ? { pages: result.pages.length, tables: result.tables.length, evidence: result.evidence.length }
    : {};

  return (
    <article>
      <header className="overflow-hidden rounded-xl border border-surface-line bg-gradient-to-r from-surface-soft via-white to-notion-blue-bg/20">
        <div className="px-4 pt-3.5 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${mimeBadgeTone(document.mimeType)}`}
              >
                <DocumentIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-base font-bold tracking-tight text-ink-strong" title={document.filename}>
                    {document.filename}
                  </h3>
                  <StatusTag status={document.status} />
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                  <span className={`rounded px-1.5 py-0.5 font-mono font-medium ${mimeBadgeTone(document.mimeType)}`}>
                    {shortMime(document.mimeType)}
                  </span>
                  <span>{formatBytes(document.sizeBytes)}</span>
                  <span>·</span>
                  <span>{formatDate(document.updatedAt)}</span>
                  <span>·</span>
                  <span className="font-mono text-ink-faint" title={document.id}>
                    {document.id.slice(0, 16)}…
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {available ? (
                <>
                  <a
                    href={originalFileUrl(document.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-2.5 py-1 text-xs font-medium text-white shadow-sm transition hover:brightness-110"
                  >
                    Open
                  </a>
                  <a
                    href={originalFileUrl(document.id, true)}
                    className="rounded-lg border border-surface-line bg-white px-2.5 py-1 text-xs font-medium text-ink transition hover:bg-surface-sidebar"
                  >
                    Download
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleVerify()}
                    disabled={check.state === 'checking'}
                    className="rounded-lg border border-surface-line bg-white px-2.5 py-1 text-xs font-medium text-ink transition hover:bg-surface-sidebar disabled:opacity-60"
                  >
                    {check.state === 'checking' ? 'Verifying…' : 'Verify'}
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-lg border border-surface-line bg-white px-2 py-1 text-xs font-medium text-ink-muted transition hover:border-notion-red-bg hover:bg-notion-red-bg hover:text-notion-red-fg"
              >
                <TrashIcon className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
            <LinkIcon className="h-3 w-3 shrink-0 text-ink-faint" />
            {available === false ? (
              <span className="text-[#89632a]">Original not stored — re-upload to enable preview and verification.</span>
            ) : (
              <a
                href={originalFileUrl(document.id)}
                target="_blank"
                rel="noreferrer"
                className="truncate font-mono text-brand hover:underline"
                title={fileUrl}
              >
                {fileUrl}
              </a>
            )}
          </div>

          {check.state === 'done' ? (
            <p
              className={`mt-2 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                check.report.valid ? 'bg-notion-green-bg text-notion-green-fg' : 'bg-notion-red-bg text-notion-red-fg'
              }`}
            >
              {check.report.valid
                ? `Verified · SHA-256 ${check.report.sha256.slice(0, 16)}… (${formatBytes(check.report.sizeBytes)})`
                : 'Mismatch · Stored file does not match the processed checksum.'}
            </p>
          ) : null}

          {check.state === 'error' ? (
            <p className="mt-2 rounded-lg bg-notion-red-bg px-2.5 py-1.5 text-xs text-notion-red-fg">{check.message}</p>
          ) : null}
        </div>

        {result ? (
          <nav
            aria-label="Document views"
            className="flex gap-1 overflow-x-auto border-t border-surface-line bg-white/80 px-3"
          >
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTab(item.id)}
                  className={`relative flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs transition ${
                    active
                      ? 'border-brand font-semibold text-ink-strong'
                      : 'border-transparent text-ink-muted hover:text-ink-strong'
                  }`}
                >
                  {item.label}
                  {counts[item.id] !== undefined ? (
                    <span
                      className={`rounded-full px-1.5 text-[10px] ${
                        active ? 'bg-notion-blue-bg text-notion-blue-fg' : 'bg-surface-sidebar text-ink-muted'
                      }`}
                    >
                      {counts[item.id]}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        ) : null}
      </header>

      {!result ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-notion-blue-bg/60 px-4 py-3.5 text-sm text-notion-blue-fg">
          <SpinnerIcon className="h-4 w-4" />
          {isPending(document.status)
            ? 'Processing your document. Scanned pages take a little longer because of OCR.'
            : 'Loading result…'}
        </div>
      ) : (
        <div className="mt-4 h-[520px] overflow-y-auto pr-1">
          {tab === 'overview' ? <Overview result={result} /> : null}
          {tab === 'pages' ? <Pages result={result} /> : null}
          {tab === 'text' ? <CodeBlock>{result.text || 'No text extracted.'}</CodeBlock> : null}
          {tab === 'tables' ? <Tables result={result} /> : null}
          {tab === 'evidence' ? <Evidence result={result} /> : null}
          {tab === 'json' ? <JsonViewer data={result} filename={document.filename} /> : null}
        </div>
      )}
    </article>
  );
}
