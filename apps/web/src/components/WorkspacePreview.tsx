import { useEffect, useState } from 'react';
import { ArrowRightIcon, DocumentIcon } from './icons';
import { SectionHeading } from './Section';

type PreviewStep = 'overview' | 'ai' | 'audit' | 'agents';

const STEPS: Array<{ id: PreviewStep; label: string; caption: string; url: string }> = [
  {
    id: 'overview',
    label: '1. Extract',
    caption: 'Pages, tables, and evidence with page locations.',
    url: '/workspace/doc_9a4f/overview',
  },
  {
    id: 'ai',
    label: '2. Understand',
    caption: 'Ask questions and get answers linked back to document evidence.',
    url: '/workspace/doc_9a4f/ai',
  },
  {
    id: 'audit',
    label: '3. Audit',
    caption: 'Template rules, normalized values, and pass/fail findings.',
    url: '/workspace/doc_9a4f/audit',
  },
  {
    id: 'agents',
    label: '4. Automate',
    caption: 'Agents run the review in parallel and pause for your approval.',
    url: '/workspace/doc_9a4f/agents',
  },
];

const TABS: Array<{ id: string; label: string; step?: PreviewStep }> = [
  { id: 'overview', label: 'Overview', step: 'overview' },
  { id: 'extracted', label: 'Extracted' },
  { id: 'audit', label: 'Audit', step: 'audit' },
  { id: 'agents', label: 'Agents', step: 'agents' },
  { id: 'ai', label: 'Ask AI', step: 'ai' },
];

const CYCLE_MS = 3800;

export function WorkspacePreview() {
  const [stepIndex, setStepIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setStepIndex((i) => (i + 1) % STEPS.length);
    }, CYCLE_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const current = STEPS[stepIndex]!;

  return (
    <section
      id="workspace-preview"
      className="relative scroll-mt-16 overflow-hidden bg-gradient-to-b from-surface-soft to-white py-24"
    >
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="Product tour"
          tone="bg-notion-orange-bg text-notion-orange-fg"
          title="One workspace for the whole document."
          description="Follow one invoice through every step: extract it, ask about it, audit it, and let agents finish the review."
        />

        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          {STEPS.map((step, index) => {
            const active = index === stepIndex;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  setStepIndex(index);
                  setPaused(true);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-ink-strong text-white shadow-sm'
                    : 'border border-surface-line bg-white text-ink-muted hover:text-ink-strong'
                }`}
              >
                {step.label}
              </button>
            );
          })}
        </div>

        <div
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          className="mt-6 overflow-hidden rounded-2xl border border-surface-line bg-white shadow-window"
        >
          {/* Window chrome */}
          <div className="flex items-center justify-between gap-3 border-b border-surface-line bg-surface-soft px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
              <span className="ml-2 rounded-md border border-surface-line bg-white px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
                {current.url}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-faint">
              <span className={`h-1.5 w-1.5 rounded-full ${paused ? 'bg-ink-ghost' : 'animate-pulse bg-notion-green-fg'}`} />
              {paused ? 'Paused' : 'Live preview'}
            </span>
          </div>

          {/* Workspace shell preview */}
          <div className="grid min-h-[380px] md:grid-cols-[220px_minmax(0,1fr)]">
            <aside className="hidden border-r border-surface-line bg-surface-sidebar p-3 md:block">
              <div className="rounded-lg border border-dashed border-ink-ghost/70 bg-white px-2.5 py-2 text-[11px] font-medium text-ink-strong">
                + Upload document
              </div>
              <p className="mt-4 px-1 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Documents (3)</p>
              <div className="mt-1.5 space-y-1">
                {[
                  { name: 'invoice-2026-04.pdf', meta: 'PDF · 420 KB', active: true },
                  { name: 'vendor-msa.docx', meta: 'DOCX · 1.2 MB', active: false },
                  { name: 'kyc-passport.png', meta: 'PNG · 890 KB', active: false },
                ].map((doc) => (
                  <div
                    key={doc.name}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left ${
                      doc.active ? 'bg-white shadow-card ring-1 ring-surface-line' : 'text-ink-muted'
                    }`}
                  >
                    <DocumentIcon className="h-3.5 w-3.5 shrink-0 text-notion-red-fg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium text-ink-strong">{doc.name}</p>
                      <p className="text-[10px] text-ink-faint">{doc.meta}</p>
                    </div>
                    <span className="h-1.5 w-1.5 rounded-full bg-notion-green-fg" />
                  </div>
                ))}
              </div>
            </aside>

            <div className="flex flex-col bg-surface-soft/50 p-5">
              {/* Mock document header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-line pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-ink-strong">invoice-2026-04.pdf</span>
                    <span className="rounded bg-notion-green-bg px-1.5 py-0.5 text-[10px] font-medium text-notion-green-fg">Completed</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-faint">PDF · 420 KB · 2 pages · 48 evidence spans</p>
                </div>
                <div className="flex flex-wrap gap-1 text-[11px]">
                  {TABS.map((tab) => (
                    <span
                      key={tab.id}
                      className={`rounded-md px-2 py-1 font-medium ${
                        current.id === tab.step ? 'bg-brand text-white' : 'bg-white text-ink-muted ring-1 ring-surface-line'
                      }`}
                    >
                      {tab.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* Animated stage content */}
              <div className="mt-4 flex-1">
                {current.id === 'overview' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {[
                        { label: 'Pages', value: '2', tone: 'bg-notion-blue-bg/60 text-notion-blue-fg' },
                        { label: 'Tables', value: '3', tone: 'bg-notion-purple-bg/60 text-notion-purple-fg' },
                        { label: 'OCR pages', value: '0', tone: 'bg-notion-orange-bg/60 text-notion-orange-fg' },
                        { label: 'Evidence', value: '48', tone: 'bg-notion-green-bg/60 text-notion-green-fg' },
                      ].map((stat) => (
                        <div key={stat.label} className={`rounded-xl px-3 py-2.5 ${stat.tone}`}>
                          <p className="text-[10px] font-medium uppercase opacity-80">{stat.label}</p>
                          <p className="mt-0.5 text-lg font-bold">{stat.value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-xl border border-surface-line bg-white p-3.5">
                      <p className="text-[11px] font-semibold text-ink-strong">8-stage pipeline · 1.4 s total</p>
                      <div className="mt-2.5 space-y-1.5">
                        {[
                          { stage: 'Detection & Parsing', ms: '620 ms', width: 'w-2/3', color: 'bg-brand' },
                          { stage: 'Layout & Tables', ms: '310 ms', width: 'w-1/3', color: 'bg-notion-purple-fg' },
                          { stage: 'Evidence & Normalization', ms: '180 ms', width: 'w-1/5', color: 'bg-notion-green-fg' },
                        ].map((row) => (
                          <div key={row.stage} className="flex items-center gap-3 text-[11px]">
                            <span className="w-36 shrink-0 text-ink-muted">{row.stage}</span>
                            <div className="h-1.5 flex-1 rounded-full bg-surface-sidebar">
                              <div className={`h-1.5 rounded-full ${row.width} ${row.color}`} />
                            </div>
                            <span className="w-12 text-right font-mono text-[10px] text-ink-faint">{row.ms}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : current.id === 'audit' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-xl bg-notion-green-bg px-3.5 py-2.5 text-xs text-notion-green-fg">
                      <span className="font-semibold">Pass · 7/7 checks passed</span>
                      <span className="text-[11px] opacity-80">Invoice audit template</span>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-surface-line bg-white text-xs">
                      {[
                        { field: 'invoiceDate', raw: '03/04/2026', norm: '→ 2026-04-03', page: 'p.1' },
                        { field: 'totalAmount', raw: '$4,500.00', norm: '→ 4500', page: 'p.1' },
                        { field: 'vendorGstin', raw: '27AAACR5055K1Z5', norm: '', page: 'p.1' },
                      ].map((row) => (
                        <div key={row.field} className="flex items-center gap-2 border-b border-surface-line px-3.5 py-2 last:border-0">
                          <span className="w-28 font-medium text-ink-strong">{row.field}</span>
                          <span className="flex-1 text-ink">
                            {row.raw}
                            {row.norm ? <span className="ml-1.5 text-[11px] text-brand">{row.norm}</span> : null}
                          </span>
                          <span className="text-[10px] text-ink-faint">{row.page}</span>
                          <span className="text-[11px] font-medium text-notion-green-fg">✓ Valid</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : current.id === 'agents' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-xl border border-surface-line bg-white px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-ink-strong">Full Document Audit</span>
                      <span className="rounded-full bg-notion-yellow-bg px-2 py-0.5 text-[10px] font-medium text-[#89632a]">waiting_approval</span>
                    </div>
                    <div className="space-y-1.5 rounded-xl border border-surface-line bg-white p-3.5">
                      {[
                        { label: 'Document understanding', state: 'done' },
                        { label: 'Classify · Extract · Anomaly (parallel)', state: 'done' },
                        { label: 'Completeness & consistency', state: 'done' },
                        { label: 'Human approval', state: 'waiting' },
                        { label: 'Compile audit findings', state: 'next' },
                      ].map((row) => (
                        <div key={row.label} className="flex items-center gap-2.5 text-[11px]">
                          <span
                            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                              row.state === 'done'
                                ? 'bg-notion-green-fg text-white'
                                : row.state === 'waiting'
                                  ? 'animate-pulse bg-notion-yellow-fg text-white'
                                  : 'bg-surface-line text-ink-faint'
                            }`}
                          >
                            {row.state === 'done' ? '✓' : ''}
                          </span>
                          <span className={row.state === 'next' ? 'text-ink-faint' : 'text-ink'}>{row.label}</span>
                          {row.state === 'waiting' && (
                            <span className="ml-auto rounded-md bg-notion-green-fg px-2 py-0.5 text-[10px] font-medium text-white">Approve</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-surface-line bg-white p-3.5">
                      <p className="text-[11px] font-medium text-ink-faint">Question</p>
                      <p className="mt-0.5 text-xs font-semibold text-ink-strong">What are the payment terms and due date?</p>
                    </div>
                    <div className="rounded-xl border border-brand/30 bg-white p-3.5">
                      <p className="text-xs leading-5 text-ink">
                        Payment is due within <span className="font-semibold text-ink-strong">30 days (May 3, 2026)</span> via wire transfer to Acme Corp.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <span className="rounded bg-notion-blue-bg px-2 py-0.5 font-mono text-[10px] text-notion-blue-fg">ev_14 · p.1</span>
                        <span className="rounded bg-notion-blue-bg px-2 py-0.5 font-mono text-[10px] text-notion-blue-fg">ev_19 · p.2</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <p className="mt-3 text-[11px] text-ink-muted">{current.caption}</p>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="/workspace"
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110"
          >
            Open Workspace
            <ArrowRightIcon className="h-4 w-4" />
          </a>
          <span className="text-xs text-ink-faint">Try it live with your own PDFs, DOCX files, or scans</span>
        </div>
      </div>
    </section>
  );
}
