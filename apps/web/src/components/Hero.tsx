import type { ReactNode } from 'react';
import { ArrowRightIcon, ChevronRightIcon, DocumentIcon, LinkIcon, ScanIcon, TableIcon } from './icons';
import { GradientText } from './Section';

const FORMATS: Array<{ label: string; tone: string }> = [
  { label: 'PDF', tone: 'bg-notion-red-bg text-notion-red-fg' },
  { label: 'DOCX', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
  { label: 'PNG', tone: 'bg-notion-green-bg text-notion-green-fg' },
  { label: 'JPEG', tone: 'bg-notion-orange-bg text-notion-orange-fg' },
  { label: 'WebP', tone: 'bg-notion-purple-bg text-notion-purple-fg' },
  { label: 'TIFF', tone: 'bg-notion-pink-bg text-notion-pink-fg' },
  { label: 'GIF', tone: 'bg-notion-yellow-bg text-notion-yellow-fg' },
];

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-32 top-0 h-96 w-96 rounded-full bg-[#2383e2]/20 blur-3xl" />
        <div className="absolute -right-24 top-10 h-96 w-96 rounded-full bg-[#9065b0]/20 blur-3xl" />
        <div className="absolute left-[15%] top-[520px] h-80 w-80 rounded-full bg-[#d9730d]/15 blur-3xl" />
        <div className="absolute right-[12%] top-[620px] h-80 w-80 rounded-full bg-[#c14c8a]/15 blur-3xl" />
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_25%,transparent_65%)]" />
      </div>

      <div className="relative mx-auto max-w-6xl px-6 pb-24 pt-16 text-center md:pt-24">
        <a
          href="/workspace"
          className="inline-flex items-center gap-2 rounded-full border border-surface-line bg-white/80 px-3 py-1 text-xs text-ink shadow-card backdrop-blur transition hover:bg-white"
        >
          <span className="rounded-full bg-gradient-to-r from-[#2383e2] to-[#9065b0] px-2 py-0.5 font-semibold text-white">
            New
          </span>
          Configurable audits are live
          <ChevronRightIcon className="h-3.5 w-3.5 text-ink-faint" />
        </a>

        <h1 className="mx-auto mt-7 max-w-4xl text-5xl font-bold leading-[1.05] tracking-tightest text-ink-strong md:text-7xl">
          Documents in.
          <br />
          <span className="font-serif font-medium italic">
            <GradientText>Structured data</GradientText>
          </span>{' '}
          out.
        </h1>

        <p className="mx-auto mt-6 max-w-xl text-lg leading-8 text-ink-muted md:text-xl">
          Upload a PDF, Word file, or scan. Get clean, traceable JSON in seconds.
        </p>

        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="/workspace"
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-5 py-2.5 text-[15px] font-medium text-white shadow-[0_8px_24px_rgba(35,131,226,0.35)] transition hover:brightness-110"
          >
            Upload a document
            <ArrowRightIcon className="h-4 w-4" />
          </a>
          <a
            href="#how-it-works"
            className="inline-flex items-center gap-2 rounded-lg border border-surface-line bg-white px-5 py-2.5 text-[15px] font-medium text-ink transition hover:bg-surface-sidebar"
          >
            See how it works
          </a>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
          {FORMATS.map((format) => (
            <span key={format.label} className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${format.tone}`}>
              {format.label}
            </span>
          ))}
        </div>

        <HeroPreview />
      </div>
    </section>
  );
}

function FloatingChip({ className, icon, title, value, tone }: {
  className: string;
  icon: ReactNode;
  title: string;
  value: string;
  tone: string;
}) {
  return (
    <div className={`absolute z-10 hidden items-center gap-3 rounded-xl bg-white px-3.5 py-2.5 text-left shadow-window lg:flex ${className}`}>
      <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-white ${tone}`}>{icon}</span>
      <span>
        <span className="block text-[11px] text-ink-faint">{title}</span>
        <span className="block text-sm font-semibold text-ink-strong">{value}</span>
      </span>
    </div>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto mt-16 max-w-5xl text-left">
      <FloatingChip
        className="-left-10 top-16"
        icon={<ScanIcon className="h-4 w-4" />}
        title="OCR applied"
        value="1 scanned page"
        tone="bg-notion-purple-fg"
      />
      <FloatingChip
        className="-right-10 top-40"
        icon={<TableIcon className="h-4 w-4" />}
        title="Tables found"
        value="2 tables · 12 cells"
        tone="bg-notion-green-fg"
      />
      <FloatingChip
        className="-bottom-6 left-1/3"
        icon={<LinkIcon className="h-4 w-4" />}
        title="Evidence"
        value="48 references"
        tone="bg-notion-pink-fg"
      />

      <div className="overflow-hidden rounded-2xl bg-white shadow-window">
        <div className="flex items-center gap-2 border-b border-surface-line bg-surface-soft px-4 py-2.5">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
          <span className="ml-3 text-xs text-ink-faint">Workspace / invoice-2026.pdf</span>
        </div>

        <div className="grid md:grid-cols-[200px_minmax(0,1fr)_minmax(0,0.9fr)]">
          <aside className="hidden border-r border-surface-line bg-surface-sidebar p-3 md:block">
            <p className="px-2 pb-2 text-[11px] font-medium uppercase tracking-wide text-ink-faint">Documents</p>
            {[
              { name: 'invoice-2026.pdf', active: true, dot: 'bg-notion-green-fg', icon: 'text-notion-red-fg' },
              { name: 'contract-v3.docx', active: false, dot: 'bg-notion-green-fg', icon: 'text-notion-blue-fg' },
              { name: 'receipt-scan.png', active: false, dot: 'bg-notion-yellow-fg', icon: 'text-notion-purple-fg' },
              { name: 'board-minutes.pdf', active: false, dot: 'bg-brand', icon: 'text-notion-red-fg' },
            ].map((item) => (
              <div
                key={item.name}
                className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] ${
                  item.active ? 'bg-white text-ink-strong shadow-card' : 'text-ink-muted'
                }`}
              >
                <DocumentIcon className={`h-4 w-4 shrink-0 ${item.icon}`} />
                <span className="truncate">{item.name}</span>
                <span className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${item.dot}`} />
              </div>
            ))}
          </aside>

          <div className="p-6 md:p-8">
            <p className="text-2xl font-bold tracking-tight text-ink-strong">invoice-2026.pdf</p>
            <dl className="mt-5 space-y-2 text-[13px]">
              <PreviewRow label="Status">
                <span className="rounded bg-notion-green-bg px-1.5 py-0.5 text-xs font-medium text-notion-green-fg">Completed</span>
              </PreviewRow>
              <PreviewRow label="Type">
                <span className="rounded bg-notion-red-bg px-1.5 py-0.5 text-xs font-medium text-notion-red-fg">PDF</span>
              </PreviewRow>
              <PreviewRow label="Pages">3</PreviewRow>
              <PreviewRow label="Duration">1.2 s</PreviewRow>
            </dl>
            <div className="mt-6 space-y-2">
              {[
                { label: 'Parsing', width: 'w-[72%]', color: 'bg-notion-blue-fg' },
                { label: 'OCR', width: 'w-[48%]', color: 'bg-notion-purple-fg' },
                { label: 'Layout', width: 'w-[30%]', color: 'bg-notion-green-fg' },
                { label: 'Evidence', width: 'w-[18%]', color: 'bg-notion-pink-fg' },
              ].map((bar) => (
                <div key={bar.label} className="grid grid-cols-[70px_1fr] items-center gap-3 text-xs text-ink-muted">
                  {bar.label}
                  <span className="h-2 rounded-full bg-surface-sidebar">
                    <span className={`block h-full rounded-full ${bar.width} ${bar.color}`} />
                  </span>
                </div>
              ))}
            </div>
          </div>

          <pre className="hidden overflow-hidden border-l border-surface-line bg-[#1f1f1e] p-6 font-mono text-[11.5px] leading-6 text-white/70 md:block">
{`{
  "status": `}<span className="text-[#8fd18b]">"completed"</span>{`,
  "metadata": { "pageCount": `}<span className="text-[#f3a56b]">3</span>{` },
  "pages": [{
    "isScanned": `}<span className="text-[#f3a56b]">false</span>{`,
    "text": `}<span className="text-[#f3c87b]">"Invoice INV-2026…"</span>{`,
    "evidenceIds": [`}<span className="text-[#f3c87b]">"ev_8f2c…"</span>{`]
  }],
  "tables": [{ "rows": `}<span className="text-[#f3a56b]">4</span>{`, "columns": `}<span className="text-[#f3a56b]">3</span>{` }],
  "warnings": []
}`}
          </pre>
        </div>
      </div>
    </div>
  );
}

function PreviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[90px_1fr] items-center">
      <dt className="text-ink-faint">{label}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
