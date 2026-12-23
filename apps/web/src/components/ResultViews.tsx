import { useMemo, useState, type ReactNode } from 'react';
import { formatDuration } from '../lib/format';
import type { NormalizedDocument } from '../types';
import { AlertIcon, ChevronRightIcon } from './icons';

const STAGE_TONE: Record<string, string> = {
  completed: 'bg-notion-green-bg text-notion-green-fg',
  failed: 'bg-notion-red-bg text-notion-red-fg',
  skipped: 'bg-notion-gray-bg text-notion-gray-fg',
};

const STAGE_BAR_COLOR: Record<string, string> = {
  ingestion: 'bg-notion-blue-fg',
  detection: 'bg-notion-blue-fg',
  parsing: 'bg-notion-orange-fg',
  'scan-detection': 'bg-notion-yellow-fg',
  ocr: 'bg-notion-purple-fg',
  layout: 'bg-notion-green-fg',
  evidence: 'bg-notion-pink-fg',
  normalization: 'bg-brand',
};

const EVIDENCE_TONE: Record<string, string> = {
  'embedded-text': 'bg-notion-orange-bg text-notion-orange-fg',
  ocr: 'bg-notion-purple-bg text-notion-purple-fg',
  layout: 'bg-notion-blue-bg text-notion-blue-fg',
  table: 'bg-notion-green-bg text-notion-green-fg',
  metadata: 'bg-notion-gray-bg text-notion-gray-fg',
};

function stageLabel(name: string): string {
  if (name === 'ocr') return 'OCR';
  const words = name.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function CodeBlock({ children }: { children: ReactNode }) {
  return (
    <pre className="h-full overflow-auto whitespace-pre-wrap break-words rounded-xl border border-surface-line bg-surface-sidebar p-5 font-mono text-[12.5px] leading-6 text-ink">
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
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-[#2c2c2b] bg-[#1b1b1a] shadow-card">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#232322] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="rounded bg-[#2383e2]/20 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#7cc4fa]">
            JSON
          </span>
          <span className="truncate font-mono text-xs text-white/75">{filename}.json</span>
          <span className="font-mono text-[11px] text-white/40">{lines.length} lines</span>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="JSON view" className="flex rounded-md bg-white/10 p-0.5">
            {(['summary', 'full'] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
                className={`rounded px-2.5 py-0.5 text-xs font-medium capitalize transition ${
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
            className="rounded-md bg-white/10 px-2.5 py-1 text-xs font-medium text-white/85 transition hover:bg-white/20"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="rounded-md bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-2.5 py-1 text-xs font-medium text-white transition hover:brightness-110"
          >
            Download
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto py-3 font-mono text-[12px] leading-6 text-white/75">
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

export function Overview({ result }: { result: NormalizedDocument }) {
  const scannedPages = result.pages.filter((page) => page.isScanned).length;
  const ocrPages = result.pages.filter((page) => page.ocrApplied).length;
  const longestStage = Math.max(1, ...result.processing.stages.map((stage) => stage.durationMs ?? 0));

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pages" value={result.metadata.pageCount || result.pages.length} tone="bg-notion-blue-bg text-notion-blue-fg" />
        <Stat label="Scanned" value={scannedPages} tone="bg-notion-orange-bg text-notion-orange-fg" />
        <Stat label="OCR applied" value={ocrPages} tone="bg-notion-purple-bg text-notion-purple-fg" />
        <Stat label="Evidence" value={result.evidence.length} tone="bg-notion-green-bg text-notion-green-fg" />
      </div>

      {result.errors.length > 0 ? (
        <Callout tone="red" title="Errors">
          {result.errors.map((item, index) => (
            <li key={`${item.code}-${index}`}>
              <span className="font-mono text-[11px]">{item.code}</span> · {item.message}
            </li>
          ))}
        </Callout>
      ) : null}

      {result.warnings.length > 0 ? (
        <Callout tone="yellow" title="Warnings">
          {result.warnings.map((item, index) => (
            <li key={`${item.code}-${index}`}>
              <span className="font-mono text-[11px]">{item.code}</span> · {item.message}
            </li>
          ))}
        </Callout>
      ) : null}

      <section>
        <div className="flex items-baseline justify-between">
          <h4 className="text-base font-semibold text-ink-strong">Pipeline</h4>
          <span className="rounded-full bg-notion-gray-bg px-2.5 py-0.5 font-mono text-xs text-ink-muted">
            Total {formatDuration(result.processing.durationMs)}
          </span>
        </div>
        <ol className="mt-3 space-y-1.5 rounded-xl border border-surface-line p-3">
          {result.processing.stages.map((stage, index) => (
            <li
              key={`${stage.name}-${index}`}
              className="grid grid-cols-[minmax(0,130px)_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-sidebar"
            >
              <span className="truncate font-medium text-ink">{stageLabel(stage.name)}</span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-sidebar">
                <span
                  className={`block h-full rounded-full ${STAGE_BAR_COLOR[stage.name] ?? 'bg-brand'}`}
                  style={{ width: `${Math.max(3, ((stage.durationMs ?? 0) / longestStage) * 100)}%` }}
                />
              </span>
              <span className="w-14 text-right font-mono text-[11px] text-ink-faint">{formatDuration(stage.durationMs)}</span>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${STAGE_TONE[stage.status] ?? STAGE_TONE.skipped}`}>
                {stage.status}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export function Pages({ result }: { result: NormalizedDocument }) {
  if (result.pages.length === 0) return <Empty>No pages were extracted.</Empty>;

  return (
    <div className="space-y-4">
      {result.pages.map((page) => (
        <article key={page.pageNumber} className="overflow-hidden rounded-xl border border-surface-line">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line bg-surface-soft px-4 py-2.5">
            <h4 className="text-sm font-semibold text-ink-strong">Page {page.pageNumber}</h4>
            <div className="flex gap-1.5">
              <Tag tone={page.isScanned ? 'bg-notion-purple-bg text-notion-purple-fg' : 'bg-notion-orange-bg text-notion-orange-fg'}>
                {page.isScanned ? 'Scanned' : 'Embedded text'}
              </Tag>
              {page.ocrApplied ? <Tag tone="bg-notion-blue-bg text-notion-blue-fg">OCR</Tag> : null}
            </div>
          </header>
          <p className="max-h-72 overflow-auto whitespace-pre-wrap px-4 py-3 text-sm leading-7 text-ink">
            {page.text || 'No text on this page.'}
          </p>
          <footer className="border-t border-surface-line bg-surface-soft px-4 py-2 text-xs text-ink-faint">
            {page.blocks.length} blocks · {page.tables.length} tables · {page.evidenceIds.length} evidence refs
          </footer>
        </article>
      ))}
    </div>
  );
}

export function Tables({ result }: { result: NormalizedDocument }) {
  if (result.tables.length === 0) return <Empty>No tables detected in this document.</Empty>;

  return (
    <div className="space-y-6">
      {result.tables.map((table, tableIndex) => {
        const grid: string[][] = Array.from({ length: table.rows }, () =>
          Array.from({ length: table.columns }, () => ''),
        );
        for (const cell of table.cells) {
          const row = grid[cell.row];
          if (row) row[cell.column] = cell.text;
        }
        return (
          <section key={table.id}>
            <p className="mb-2 text-xs font-medium text-ink-muted">
              Table {tableIndex + 1} · Page {table.pageNumber} · {table.rows} × {table.columns}
            </p>
            <div className="overflow-auto rounded-xl border border-surface-line">
              <table className="min-w-full text-left text-sm">
                <tbody>
                  {grid.map((row, rowIndex) => (
                    <tr
                      key={`${table.id}-${rowIndex}`}
                      className={rowIndex === 0 ? 'bg-notion-blue-bg/60 font-medium text-ink-strong' : 'text-ink even:bg-surface-soft'}
                    >
                      {row.map((cell, columnIndex) => (
                        <td
                          key={`${table.id}-${rowIndex}-${columnIndex}`}
                          className="border-b border-r border-surface-line px-3 py-2 align-top last:border-r-0"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function Evidence({ result }: { result: NormalizedDocument }) {
  if (result.evidence.length === 0) return <Empty>No evidence references recorded.</Empty>;

  return (
    <ul className="divide-y divide-surface-line rounded-xl border border-surface-line">
      {result.evidence.map((item) => (
        <li key={item.id} className="px-4 py-3 hover:bg-surface-soft">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone={EVIDENCE_TONE[item.source] ?? EVIDENCE_TONE.metadata}>{item.source}</Tag>
            {item.location.pageNumber ? (
              <span className="text-xs text-ink-muted">Page {item.location.pageNumber}</span>
            ) : null}
            <span className="ml-auto font-mono text-[11px] text-ink-faint">{item.id}</span>
          </div>
          <p className="mt-1.5 line-clamp-3 text-sm leading-6 text-ink">{item.text || 'No excerpt stored.'}</p>
        </li>
      ))}
    </ul>
  );
}

export function ExtractedContent({ result }: { result: NormalizedDocument }) {
  const [open, setOpen] = useState<Record<string, boolean>>({
    pages: false,
    text: false,
    tables: false,
    evidence: false,
  });

  const sections = [
    {
      id: 'pages',
      title: 'Pages',
      description: 'Page-by-page text, layout blocks, and OCR status',
      badge: `${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'}`,
      tone: 'bg-notion-blue-bg text-notion-blue-fg',
      content: <Pages result={result} />,
    },
    {
      id: 'text',
      title: 'Text',
      description: 'Full plain-text extracted from the document',
      badge: result.text ? `${result.text.length.toLocaleString()} chars` : 'Empty',
      tone: 'bg-notion-green-bg text-notion-green-fg',
      content: <CodeBlock>{result.text || 'No text extracted.'}</CodeBlock>,
    },
    {
      id: 'tables',
      title: 'Tables',
      description: 'Structured rows and columns detected across pages',
      badge: `${result.tables.length} ${result.tables.length === 1 ? 'table' : 'tables'}`,
      tone: 'bg-notion-orange-bg text-notion-orange-fg',
      content: <Tables result={result} />,
    },
    {
      id: 'evidence',
      title: 'Evidence',
      description: 'Indexed excerpts with source type and page references',
      badge: `${result.evidence.length} refs`,
      tone: 'bg-notion-purple-bg text-notion-purple-fg',
      content: <Evidence result={result} />,
    },
  ];

  const allOpen = sections.every((s) => open[s.id]);
  const toggle = (id: string) => setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  const toggleAll = () =>
    setOpen(Object.fromEntries(sections.map((s) => [s.id, !allOpen])));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-muted">Click any card to expand its extracted content.</p>
        <button
          type="button"
          onClick={toggleAll}
          className="rounded-lg border border-surface-line bg-white px-2.5 py-1 text-xs font-medium text-ink-muted transition hover:bg-surface-sidebar hover:text-ink-strong"
        >
          {allOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>
      {sections.map((section) => {
        const isOpen = Boolean(open[section.id]);
        return (
          <section
            key={section.id}
            className="overflow-hidden rounded-xl border border-surface-line bg-white shadow-card transition hover:border-ink-ghost/70"
          >
            <button
              type="button"
              onClick={() => toggle(section.id)}
              aria-expanded={isOpen}
              className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-surface-soft/70"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-ink-strong">{section.title}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${section.tone}`}>
                    {section.badge}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">{section.description}</p>
              </div>
              <ChevronRightIcon
                className={`h-4 w-4 shrink-0 text-ink-faint transition-transform ${isOpen ? 'rotate-90 text-brand' : ''}`}
              />
            </button>
            {isOpen ? <div className="border-t border-surface-line bg-surface-soft/30 p-5">{section.content}</div> : null}
          </section>
        );
      })}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`rounded-xl px-4 py-3.5 ${tone}`}>
      <p className="text-xs font-medium opacity-80">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-ink-strong">{value}</p>
    </div>
  );
}

function Tag({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone ?? ''}`}>{children}</span>;
}

function Callout({ tone, title, children }: { tone: 'red' | 'yellow'; title: string; children: ReactNode }) {
  const styles = tone === 'red' ? 'bg-notion-red-bg text-notion-red-fg' : 'bg-notion-yellow-bg text-[#89632a]';
  return (
    <div className={`flex gap-3 rounded-xl px-4 py-3 ${styles}`}>
      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <ul className="mt-1 space-y-1 text-sm">{children}</ul>
      </div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-surface-line px-4 py-10 text-center text-sm text-ink-faint">
      {children}
    </div>
  );
}
