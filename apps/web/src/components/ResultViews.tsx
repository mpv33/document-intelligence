import { useMemo, useState, type ReactNode } from 'react';
import { formatBytes, formatDuration, shortMime } from '../lib/format';
import type { NormalizedDocument } from '../types';
import { AlertIcon, ChevronRightIcon } from './icons';

const EVIDENCE_TONE: Record<string, string> = {
  'embedded-text': 'bg-notion-orange-bg text-notion-orange-fg',
  ocr: 'bg-notion-purple-bg text-notion-purple-fg',
  layout: 'bg-notion-blue-bg text-notion-blue-fg',
  table: 'bg-notion-green-bg text-notion-green-fg',
  metadata: 'bg-notion-gray-bg text-notion-gray-fg',
};

const STAGE_LABELS: Record<string, string> = {
  ingestion: 'Ingestion',
  detection: 'Type detection',
  parsing: 'Parsing',
  'scan-detection': 'Scanned-page detection',
  ocr: 'OCR',
  layout: 'Layout and tables',
  evidence: 'Evidence',
  normalization: 'Normalization',
};

function stageLabel(name: string): string {
  if (STAGE_LABELS[name]) return STAGE_LABELS[name]!;
  const words = name.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function stageStatusLabel(status: string): string {
  if (status === 'completed') return 'done';
  if (status === 'skipped') return 'not needed';
  return status;
}

export function CodeBlock({ children }: { children: ReactNode }) {
  return (
    <pre className="h-full overflow-auto whitespace-pre-wrap break-words rounded-md border border-surface-line bg-surface-sidebar p-5 font-mono text-[12.5px] leading-6 text-ink">
      {children}
    </pre>
  );
}

const JSON_TOKEN_RE = /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

function highlightJsonLine(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  JSON_TOKEN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = JSON_TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'text-[#f3a56b]'; // number
    if (token.startsWith('"')) {
      cls = match[3] ? 'text-[#7cc4fa]' : 'text-[#8fd18b]'; // key vs string
    } else if (token === 'true' || token === 'false') {
      cls = 'text-[#c9a7f0]';
    } else if (token === 'null') {
      cls = 'text-[#f08aa8]';
    }
    parts.push(
      <span key={key++} className={cls}>
        {token}
      </span>,
    );
    lastIndex = match.index + token.length;
  }
  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

const PREVIEW_CHARS = 200;

function buildSummary(data: NormalizedDocument) {
  return {
    id: data.id,
    status: data.status,
    source: data.source,
    metadata: data.metadata,
    counts: {
      pages: data.pages.length,
      tables: data.tables.length,
      evidence: data.evidence.length,
      textCharacters: data.text.length,
    },
    pages: data.pages.map((page) => ({
      pageNumber: page.pageNumber,
      isScanned: page.isScanned,
      ocrApplied: page.ocrApplied,
      characters: page.text.length,
      textPreview:
        page.text.length > PREVIEW_CHARS ? `${page.text.slice(0, PREVIEW_CHARS)}…` : page.text,
    })),
    tables: data.tables.map((table) => ({
      id: table.id,
      pageNumber: table.pageNumber,
      rows: table.rows,
      columns: table.columns,
    })),
    warnings: data.warnings,
    errors: data.errors,
    processing: {
      startedAt: data.processing.startedAt,
      completedAt: data.processing.completedAt,
      durationMs: data.processing.durationMs,
      stages: data.processing.stages.map((stage) => ({
        name: stage.name,
        status: stage.status,
        durationMs: stage.durationMs,
      })),
    },
  };
}

type JsonMode = 'summary' | 'full';

export function JsonViewer({ data, filename }: { data: NormalizedDocument; filename: string }) {
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<JsonMode>('summary');
  const fullFormatted = useMemo(() => JSON.stringify(data, null, 2), [data]);
  const summaryFormatted = useMemo(() => JSON.stringify(buildSummary(data), null, 2), [data]);
  const formatted = mode === 'full' ? fullFormatted : summaryFormatted;
  const lines = useMemo(() => formatted.split('\n'), [formatted]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(fullFormatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in non-secure contexts
    }
  }

  function handleDownload() {
    const blob = new Blob([fullFormatted], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace(/\.[^.]+$/, '')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-md border border-[#2c2c2b] bg-[#1b1b1a] shadow-card">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#232322] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="rounded bg-[#2383e2]/20 px-1.5 py-0.5 font-mono text-[12.5px] font-medium text-[#7cc4fa]">
            JSON
          </span>
          <span className="truncate font-mono text-[13px] text-white/75">{filename}.json</span>
          <span className="font-mono text-[12.5px] text-white/40">{lines.length} lines</span>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="JSON view" className="flex rounded-md bg-white/10 p-0.5">
            {(['summary', 'full'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
                className={`rounded px-2.5 py-0.5 text-[13px] font-medium capitalize transition ${
                  mode === option ? 'bg-white/25 text-white' : 'text-white/60 hover:text-white/90'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            title="Copies the full JSON"
            className="rounded-md bg-white/10 px-2.5 py-1 text-[13px] font-medium text-white/85 transition hover:bg-white/20"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="rounded-md bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-2.5 py-1 text-[13px] font-medium text-white transition hover:brightness-110"
          >
            Download
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto py-3 font-mono text-[13px] leading-6 text-white/75">
        {lines.map((line, index) => (
          <div key={index} className="flex px-4 hover:bg-white/[0.04]">
            <span className="w-10 shrink-0 select-none pr-4 text-right text-white/25">{index + 1}</span>
            <span className="whitespace-pre">{highlightJsonLine(line)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Overview({
  result,
  sha256,
  onRunAudit,
  onGetFields,
  onReprocess,
  reprocessBusy,
}: {
  result: NormalizedDocument;
  sha256?: string;
  onRunAudit?: () => void;
  onGetFields?: () => void;
  onReprocess?: () => void;
  reprocessBusy?: boolean;
}) {
  const shortHash = sha256 ? `${sha256.slice(0, 4)}…${sha256.slice(-4)}` : '—';
  const pageCount = result.metadata.pageCount || result.pages.length;

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-md border border-surface-line bg-white text-[13px]">
        <div className="grid grid-cols-[72px_minmax(0,1fr)_72px_minmax(0,1fr)] divide-y divide-surface-line">
          <div className="bg-surface-soft px-3 py-2 font-medium text-ink-muted">File</div>
          <div className="truncate px-3 py-2 font-semibold text-ink-strong" title={result.source.filename}>
            {result.source.filename}
          </div>
          <div className="border-l border-surface-line bg-surface-soft px-3 py-2 font-medium text-ink-muted">Type</div>
          <div className="px-3 py-2 text-ink">{shortMime(result.source.mimeType)}</div>

          <div className="bg-surface-soft px-3 py-2 font-medium text-ink-muted">Size</div>
          <div className="px-3 py-2 text-ink">{formatBytes(result.source.sizeBytes)}</div>
          <div className="border-l border-surface-line bg-surface-soft px-3 py-2 font-medium text-ink-muted">Pages</div>
          <div className="px-3 py-2 text-ink">{pageCount}</div>

          <div className="bg-surface-soft px-3 py-2 font-medium text-ink-muted">SHA-256</div>
          <div className="px-3 py-2 font-mono text-[12.5px] text-ink" title={sha256}>
            {shortHash}
          </div>
          <div className="border-l border-surface-line bg-surface-soft px-3 py-2 font-medium text-ink-muted">Warnings</div>
          <div className="px-3 py-2 text-ink">{result.warnings.length}</div>
        </div>
      </div>

      {result.errors.length > 0 ? (
        <Callout tone="red" title="Errors">
          {result.errors.map((item, index) => (
            <li key={`${item.code}-${index}`}>
              <span className="font-mono text-[12.5px]">{item.code}</span> · {item.message}
            </li>
          ))}
        </Callout>
      ) : null}

      {result.warnings.length > 0 ? (
        <Callout tone="yellow" title="Warnings">
          {result.warnings.map((item, index) => (
            <li key={`${item.code}-${index}`}>
              <span className="font-mono text-[12.5px]">{item.code}</span> · {item.message}
            </li>
          ))}
        </Callout>
      ) : null}

      <section>
        <h4 className="text-[14px] font-semibold text-ink-strong">Extraction pipeline</h4>
        <div className="mt-2.5 overflow-hidden rounded-md border border-surface-line bg-white">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-surface-line bg-surface-soft text-[12.5px] text-ink-muted">
                <th className="w-9 px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Stage</th>
                <th className="w-28 px-3 py-2 font-medium">Status</th>
                <th className="w-24 px-3 py-2 font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-line">
              {result.processing.stages.map((stage, index) => (
                <tr key={`${stage.name}-${index}`}>
                  <td className="px-3 py-2 text-ink-faint">{index + 1}</td>
                  <td className="px-3 py-2 text-ink">{stageLabel(stage.name)}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex rounded border px-1.5 py-0.5 text-[11.5px] font-medium ${
                        stage.status === 'completed'
                          ? 'border-notion-green-fg/25 bg-notion-green-bg text-notion-green-fg'
                          : stage.status === 'failed'
                            ? 'border-notion-red-fg/25 bg-notion-red-bg text-notion-red-fg'
                            : 'border-surface-line bg-surface-soft text-ink-muted'
                      }`}
                    >
                      {stageStatusLabel(stage.status)}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[12.5px] text-ink-muted">
                    {stage.status === 'skipped' ? '—' : formatDuration(stage.durationMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {onRunAudit || onGetFields || onReprocess ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {onRunAudit ? (
            <button
              type="button"
              onClick={onRunAudit}
              className="rounded-md bg-[#2c4a7c] px-3.5 py-1.5 text-[13px] font-medium text-white transition hover:bg-[#233c66]"
            >
              Run audit
            </button>
          ) : null}
          {onGetFields ? (
            <button
              type="button"
              onClick={onGetFields}
              className="rounded-md border border-surface-line bg-white px-3.5 py-1.5 text-[13px] font-medium text-ink transition hover:bg-surface-sidebar"
            >
              Get custom fields
            </button>
          ) : null}
          {onReprocess ? (
            <button
              type="button"
              disabled={reprocessBusy}
              onClick={onReprocess}
              className="rounded-md border border-surface-line bg-white px-3.5 py-1.5 text-[13px] font-medium text-ink transition hover:bg-surface-sidebar disabled:opacity-50"
            >
              {reprocessBusy ? 'Reprocessing…' : 'Reprocess'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

type Page = NormalizedDocument['pages'][number];
type Block = Page['blocks'][number];
type Table = NormalizedDocument['tables'][number];

const KV_LINE = /^([A-Za-z][A-Za-z0-9 /&#.()'-]{1,40}?)\s*:\s*(.{1,200})$/;
const EVIDENCE_PREVIEW = 8;

interface KeyValue {
  key: string;
  value: string;
  pageNumber: number;
}

function extractKeyValues(result: NormalizedDocument): KeyValue[] {
  const pairs: KeyValue[] = [];
  const seen = new Set<string>();
  for (const page of result.pages) {
    const texts = page.blocks.length ? page.blocks.filter((block) => block.type !== 'table').map((block) => block.text) : [page.text];
    for (const line of texts.flatMap((text) => text.split(/\n+/))) {
      const match = line.trim().match(KV_LINE);
      if (!match) continue;
      const key = match[1]!.trim();
      const value = match[2]!.trim();
      if (!value || /^https?$/i.test(key)) continue;
      const id = `${key.toLowerCase()}|${value.toLowerCase()}`;
      if (seen.has(id)) continue;
      seen.add(id);
      pairs.push({ key, value, pageNumber: page.pageNumber });
    }
  }
  return pairs;
}

function tableGrid(table: Table): string[][] {
  const grid = Array.from({ length: table.rows }, () => Array.from({ length: table.columns }, () => ''));
  for (const cell of table.cells) {
    const row = grid[cell.row];
    if (row) row[cell.column] = cell.text;
  }
  return grid;
}

function Section({
  id,
  title,
  count,
  description,
  actions,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  count: string;
  description: string;
  actions?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section id={`extracted-${id}`} className="scroll-mt-16 overflow-hidden rounded-md border border-surface-line bg-white shadow-sm transition hover:border-ink-ghost">
      <div className="flex items-center gap-2 px-4 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 text-[14.5px] font-semibold text-ink-strong">
              {title}
              <span className="rounded-full bg-surface-sidebar px-2 py-0.5 text-[12px] font-medium text-ink-muted">{count}</span>
            </h3>
            <p className="text-[12.5px] text-ink-muted">{description}</p>
          </div>
          <ChevronRightIcon className={`h-4 w-4 shrink-0 text-ink-faint transition-transform ${open ? 'rotate-90 text-brand' : ''}`} />
        </button>
        {actions ? <div className="shrink-0 pl-1">{actions}</div> : null}
      </div>
      {open ? <div className="border-t border-surface-line bg-surface-soft/30 p-4">{children}</div> : null}
    </section>
  );
}

function BlockView({ block }: { block: Block }) {
  const text = block.text.trim();
  if (!text || block.type === 'table') return null;
  if (block.type === 'heading') {
    return <h4 className="pt-1 text-[15px] font-semibold leading-6 text-ink-strong">{text}</h4>;
  }
  if (block.type === 'list') {
    const items = text.split(/\n+/).map((item) => item.replace(/^\s*(?:[-*•▪◦]|\d+[.)])\s*/, '').trim()).filter(Boolean);
    return (
      <ul className="list-disc space-y-1 pl-5 text-[14px] leading-6 text-ink marker:text-ink-faint">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.type === 'header' || block.type === 'footer') {
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-ink-faint">
        <span className="rounded bg-surface-sidebar px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide">{block.type}</span>
        {text}
      </p>
    );
  }
  return <p className="whitespace-pre-wrap text-[14px] leading-6 text-ink">{text}</p>;
}

function PageContent({ page }: { page: Page }) {
  const blocks = page.blocks.filter((block) => block.type !== 'table' && block.text.trim());
  return (
    <article className="overflow-hidden rounded-md border border-surface-line bg-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-surface-line bg-surface-soft px-4 py-2">
        <span className="text-[13px] font-semibold text-ink-strong">Page {page.pageNumber}</span>
        <Tag tone={page.isScanned ? 'bg-notion-purple-bg text-notion-purple-fg' : 'bg-notion-gray-bg text-notion-gray-fg'}>
          {page.isScanned ? 'Scanned' : 'Digital text'}
        </Tag>
        {page.ocrApplied ? <Tag tone="bg-notion-blue-bg text-notion-blue-fg">OCR</Tag> : null}
        <span className="ml-auto text-[12px] text-ink-faint">
          {page.blocks.length} blocks · {page.tables.length} tables
        </span>
      </header>
      <div className="px-5 py-4">
        {blocks.length ? (
          <div className="max-w-3xl space-y-3">
            {blocks.map((block) => (
              <BlockView key={block.id} block={block} />
            ))}
          </div>
        ) : page.text.trim() ? (
          <p className="max-w-3xl whitespace-pre-wrap text-[14px] leading-6 text-ink">{page.text}</p>
        ) : (
          <p className="text-[13px] text-ink-faint">No text on this page.</p>
        )}
      </div>
    </article>
  );
}

function TableView({ table, index }: { table: Table; index: number }) {
  const [head, ...body] = tableGrid(table);
  return (
    <figure>
      <figcaption className="mb-2 flex items-center gap-2 text-[13px]">
        <span className="font-semibold text-ink-strong">Table {index + 1}</span>
        <span className="text-ink-faint">
          Page {table.pageNumber} · {table.rows} rows × {table.columns} columns
        </span>
      </figcaption>
      <div className="overflow-x-auto rounded-md border border-surface-line">
        <table className="min-w-full whitespace-nowrap text-left text-[13.5px]">
          {head ? (
            <thead className="bg-surface-sidebar text-[12.5px] font-semibold text-ink-strong">
              <tr>
                {head.map((cell, column) => (
                  <th key={column} className="border-b border-surface-line px-3 py-2 align-middle">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {body.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-surface-line last:border-0 even:bg-surface-soft/60">
                {row.map((cell, column) => (
                  <td key={column} className="px-3 py-2 align-middle text-ink">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

type SectionId = 'fields' | 'content' | 'tables' | 'evidence';

export function ExtractedContent({ result }: { result: NormalizedDocument }) {
  const keyValues = useMemo(() => extractKeyValues(result), [result]);
  const [openMap, setOpenMap] = useState<Record<SectionId, boolean>>({
    fields: false,
    content: false,
    tables: false,
    evidence: false,
  });
  const [showAllEvidence, setShowAllEvidence] = useState(false);
  const [copied, setCopied] = useState(false);

  const allOpen = Object.values(openMap).every(Boolean);
  const isOpen = (id: SectionId) => openMap[id];
  const toggleSection = (id: SectionId) => setOpenMap((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleAll = () => {
    const next = !allOpen;
    setOpenMap({ fields: next, content: next, tables: next, evidence: next });
  };

  const evidence = showAllEvidence ? result.evidence : result.evidence.slice(0, EVIDENCE_PREVIEW);

  async function copyText() {
    await navigator.clipboard.writeText(result.text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-ink-muted">Click a section to expand or collapse it.</p>
        <button
          type="button"
          onClick={toggleAll}
          className="rounded-md border border-surface-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-strong shadow-sm transition hover:bg-surface-soft"
        >
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      <Section
        id="fields"
        title="Key-value pairs"
        count={String(keyValues.length)}
        description="Labeled values detected in the document text"
        open={isOpen('fields')}
        onToggle={() => toggleSection('fields')}
      >
        {keyValues.length ? (
          <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            {keyValues.map((pair) => (
              <div
                key={`${pair.key}-${pair.value}`}
                className="rounded-md border border-surface-line bg-surface-soft/60 px-3 py-2.5 transition hover:border-brand/40 hover:bg-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words text-[12px] font-semibold uppercase tracking-wide text-ink-muted">{pair.key}</span>
                  <span className="shrink-0 rounded bg-white px-1.5 text-[11.5px] text-ink-faint ring-1 ring-surface-line">p.{pair.pageNumber}</span>
                </div>
                <p className="mt-1 break-words text-[14px] font-semibold text-ink-strong">{pair.value}</p>
              </div>
            ))}
          </div>
        ) : (
          <Empty>No labeled values were detected. Use Custom fields to extract specific values.</Empty>
        )}
      </Section>

      <Section
        id="content"
        title="Content"
        count={`${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'}`}
        description="Headings, paragraphs, and lists in reading order"
        open={isOpen('content')}
        onToggle={() => toggleSection('content')}
        actions={
          result.text ? (
            <button
              type="button"
              onClick={() => void copyText()}
              className="rounded-md border border-surface-line bg-white px-2.5 py-1 text-[12.5px] font-medium text-ink-strong shadow-sm transition hover:bg-surface-soft"
            >
              {copied ? 'Copied' : 'Copy text'}
            </button>
          ) : null
        }
      >
        {result.pages.length ? (
          <div className="space-y-4">
            {result.pages.map((page) => (
              <PageContent key={page.pageNumber} page={page} />
            ))}
          </div>
        ) : (
          <Empty>No pages were extracted.</Empty>
        )}
      </Section>

      <Section
        id="tables"
        title="Tables"
        count={String(result.tables.length)}
        description="Rows and columns detected across pages"
        open={isOpen('tables')}
        onToggle={() => toggleSection('tables')}
      >
        {result.tables.length ? (
          <div className="space-y-6">
            {result.tables.map((table, index) => (
              <TableView key={table.id} table={table} index={index} />
            ))}
          </div>
        ) : (
          <Empty>No tables detected in this document.</Empty>
        )}
      </Section>

      <Section
        id="evidence"
        title="Evidence"
        count={String(result.evidence.length)}
        description="Source excerpts that back every extracted value"
        open={isOpen('evidence')}
        onToggle={() => toggleSection('evidence')}
      >
        {result.evidence.length ? (
          <>
            <ul className="divide-y divide-surface-line overflow-hidden rounded-md border border-surface-line">
              {evidence.map((item) => (
                <li key={item.id} className="flex gap-3 px-3 py-2.5">
                  <div className="w-24 shrink-0 space-y-1">
                    <Tag tone={EVIDENCE_TONE[item.source] ?? EVIDENCE_TONE.metadata}>{item.source}</Tag>
                    {item.location.pageNumber ? <p className="text-[12px] text-ink-faint">Page {item.location.pageNumber}</p> : null}
                  </div>
                  <p className="line-clamp-2 min-w-0 flex-1 text-[13.5px] leading-6 text-ink">{item.text || 'No excerpt stored.'}</p>
                  <span className="hidden shrink-0 font-mono text-[11.5px] text-ink-faint md:inline">{item.id}</span>
                </li>
              ))}
            </ul>
            {result.evidence.length > EVIDENCE_PREVIEW ? (
              <button
                type="button"
                onClick={() => setShowAllEvidence((value) => !value)}
                className="mt-3 text-[13px] font-medium text-brand hover:underline"
              >
                {showAllEvidence ? 'Show fewer' : `Show all ${result.evidence.length}`}
              </button>
            ) : null}
          </>
        ) : (
          <Empty>No evidence references recorded.</Empty>
        )}
      </Section>
    </div>
  );
}

function Tag({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={`rounded px-1.5 py-0.5 text-[12.5px] font-medium ${tone ?? ''}`}>{children}</span>;
}

function Callout({ tone, title, children }: { tone: 'red' | 'yellow'; title: string; children: ReactNode }) {
  const styles = tone === 'red' ? 'bg-notion-red-bg text-notion-red-fg' : 'bg-notion-yellow-bg text-[#89632a]';
  return (
    <div className={`flex gap-3 rounded-md px-4 py-3 ${styles}`}>
      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="text-[14.5px] font-semibold">{title}</p>
        <ul className="mt-1 space-y-1 text-[14.5px]">{children}</ul>
      </div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-surface-line px-4 py-10 text-center text-[14.5px] text-ink-faint">
      {children}
    </div>
  );
}
