import { useEffect, useState } from 'react';
import { ArrowRightIcon, DocumentIcon } from './icons';
import { SectionHeading } from './Section';

type PreviewStep = 'overview' | 'fields' | 'audit' | 'review';

const STEPS: Array<{ id: PreviewStep; label: string; caption: string; url: string }> = [
  {
    id: 'overview',
    label: '1. Extract',
    caption: 'Pages, tables, and evidence with page locations.',
    url: '/workspace/doc_9a4f/overview',
  },
  {
    id: 'fields',
    label: '2. Custom fields',
    caption: 'Ask in plain English and get typed values, each with a source and confidence.',
    url: '/workspace/doc_9a4f/fields',
  },
  {
    id: 'audit',
    label: '3. AI audit',
    caption: 'Suggested checks, with totals and dates calculated by code.',
    url: '/workspace/doc_9a4f/audit',
  },
  {
    id: 'review',
    label: '4. Review',
    caption: 'Anything under 85% confidence waits for a person to approve it.',
    url: '/workspace/doc_9a4f/fields',
  },
];

const TABS: Array<{ id: string; label: string; step?: PreviewStep }> = [
  { id: 'overview', label: 'Overview', step: 'overview' },
  { id: 'extracted', label: 'Extracted' },
  { id: 'fields', label: 'Custom fields', step: 'fields' },
  { id: 'audit', label: 'AI audit', step: 'audit' },
  { id: 'review', label: 'History', step: 'review' },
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
          description="Follow one candidate resume through every step: extract it, pull the fields you need, audit it against role rules, and approve what AI is unsure of."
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
                  { name: 'priya-sharma-resume-2026.pdf', meta: 'PDF · 3.3 KB', active: true },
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
                    <span className="text-sm font-bold text-ink-strong">priya-sharma-resume-2026.pdf</span>
                    <span className="rounded bg-notion-green-bg px-1.5 py-0.5 text-[10px] font-medium text-notion-green-fg">Completed</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-faint">PDF · 3.3 KB · 1 page · 8 evidence spans</p>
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
                      <span className="font-semibold">2 passed · 1 needs review</span>
                      <span className="text-[11px] opacity-80">Suggested screening checks</span>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-surface-line bg-white text-xs">
                      {[
                        { check: 'Total experience is at least 5 years', detail: '2.5 + 2.5 + 1.5 = 6.5 yrs', ok: true },
                        { check: 'Expected salary is within $165,000 budget', detail: '$158,000 <= $165,000', ok: true },
                        { check: 'Work authorization status is stated', detail: 'Not found in the resume', ok: false },
                      ].map((row) => (
                        <div key={row.check} className="flex items-center gap-2 border-b border-surface-line px-3.5 py-2 last:border-0">
                          <span className="flex-1 font-medium text-ink-strong">{row.check}</span>
                          <span className="hidden font-mono text-[10px] text-ink-faint sm:inline">{row.detail}</span>
                          <span className={`text-[11px] font-medium ${row.ok ? 'text-notion-green-fg' : 'text-[#89632a]'}`}>
                            {row.ok ? '✓ Passed' : '! Review'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : current.id === 'review' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between rounded-xl border border-surface-line bg-white px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-ink-strong">Needs your approval</span>
                      <span className="rounded-full bg-notion-yellow-bg px-2 py-0.5 text-[10px] font-medium text-[#89632a]">1 value under 85%</span>
                    </div>
                    <div className="rounded-xl border border-surface-line bg-white p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink-strong">noticePeriod</span>
                        <span className="font-mono text-[11px] text-ink">30 days (flexible)</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-surface-sidebar">
                          <div className="h-1.5 w-[76%] rounded-full bg-notion-yellow-fg" />
                        </div>
                        <span className="font-mono text-[10px] text-ink-faint">76%</span>
                      </div>
                      <div className="mt-3 flex gap-1.5">
                        <span className="rounded-md bg-notion-green-fg px-2 py-0.5 text-[10px] font-medium text-white">Approve</span>
                        <span className="rounded-md border border-surface-line px-2 py-0.5 text-[10px] font-medium text-ink-muted">Edit</span>
                        <span className="rounded-md border border-surface-line px-2 py-0.5 text-[10px] font-medium text-ink-muted">Reject</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-surface-line bg-white p-3.5">
                      <p className="text-[11px] font-medium text-ink-faint">Prompt</p>
                      <p className="mt-0.5 text-xs font-semibold text-ink-strong">Candidate name, total years of experience, expected salary and notice period</p>
                    </div>
                    <div className="overflow-hidden rounded-xl border border-brand/30 bg-white text-xs">
                      {[
                        { field: 'candidateName', value: 'Priya Sharma', confidence: '99%', ev: 'ev_01 · p.1' },
                        { field: 'totalExperienceYears', value: '6.5', confidence: '97%', ev: 'ev_08 · p.1' },
                        { field: 'expectedSalaryUsd', value: '158000', confidence: '96%', ev: 'ev_05 · p.1' },
                      ].map((row) => (
                        <div key={row.field} className="flex items-center gap-2 border-b border-surface-line px-3.5 py-2 last:border-0">
                          <span className="w-36 font-medium text-ink-strong">{row.field}</span>
                          <span className="flex-1 text-ink">{row.value}</span>
                          <span className="rounded bg-notion-blue-bg px-2 py-0.5 font-mono text-[10px] text-notion-blue-fg">{row.ev}</span>
                          <span className="w-9 text-right text-[11px] font-medium text-notion-green-fg">{row.confidence}</span>
                        </div>
                      ))}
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
            href="/demo"
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-110"
          >
            Try live demo
            <ArrowRightIcon className="h-4 w-4" />
          </a>
          <a
            href="/workspace"
            className="inline-flex items-center rounded-lg border border-surface-line bg-white px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-surface-sidebar"
          >
            Open Workspace
          </a>
        </div>
      </div>
    </section>
  );
}
