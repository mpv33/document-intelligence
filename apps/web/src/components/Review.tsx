import { ArrowRightIcon } from './icons';
import { GradientText, SectionHeading } from './Section';

const FEATURES = ['Custom fields', 'AI audit', 'Confidence gate', 'Evidence links', 'Computed checks', 'Saved prompts', 'Review log'];

const STEPS: Array<{ label: string; detail: string; status: 'done' | 'waiting' | 'next'; computed?: boolean }> = [
  { label: 'Read the document', detail: '1 page · 1 table · 8 evidence refs', status: 'done' },
  { label: 'Extract custom fields', detail: '5 fields · 1 under 85% confidence', status: 'done' },
  { label: 'Run screening checks', detail: '2 passed · 1 needs review', status: 'done', computed: true },
  { label: 'Human approval', detail: 'noticePeriod · 76% confidence', status: 'waiting' },
  { label: 'Export approved JSON', detail: 'Runs after approval', status: 'next' },
];

const STEP_TONE = {
  done: 'bg-notion-green-fg text-white',
  waiting: 'bg-notion-yellow-fg text-white animate-pulse',
  next: 'bg-surface-line text-ink-faint',
} as const;

const POINTS = [
  { title: 'Suggestions per document', body: 'Fields and checks tailored to resumes, invoices, contracts, and more.' },
  { title: 'Math done by code', body: 'Totals, dates, and thresholds are calculated, not predicted.' },
  { title: 'Human in the loop', body: 'Anything under 85% confidence waits until a reviewer approves, edits, or rejects it.' },
  { title: 'Full traceability', body: 'Every value links to its page, and every decision is logged with who made it.' },
];

export function Review() {
  return (
    <section id="review" className="scroll-mt-16 bg-gradient-to-b from-white via-notion-purple-bg/40 to-white py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Step 04 · Review"
            tone="bg-notion-purple-bg text-notion-purple-fg"
            title={
              <>
                AI does the reading. <GradientText>You make the call</GradientText>.
              </>
            }
            description="Custom fields and AI audits do the heavy lifting, then stop for a person whenever confidence is low."
          />

          <dl className="mt-8 grid gap-5 sm:grid-cols-2">
            {POINTS.map((point) => (
              <div key={point.title}>
                <dt className="text-sm font-semibold text-ink-strong">{point.title}</dt>
                <dd className="mt-1 text-sm leading-6 text-ink-muted">{point.body}</dd>
              </div>
            ))}
          </dl>

          <a
            href="/demo"
            className="mt-8 inline-flex items-center gap-2 rounded-lg bg-ink-strong px-4 py-2 text-sm font-medium text-white transition hover:bg-ink"
          >
            Try it in the live demo
            <ArrowRightIcon className="h-4 w-4" />
          </a>
        </div>

        <div className="rounded-3xl bg-gradient-to-br from-[#9065b0] to-[#2383e2] p-[2px] shadow-window">
          <div className="rounded-[22px] bg-white p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-ink-strong">Candidate screening</p>
                <p className="font-mono text-[11px] text-ink-faint">priya-sharma-resume-2026.pdf</p>
              </div>
              <span className="rounded-full bg-notion-yellow-bg px-2.5 py-0.5 text-[11px] font-medium text-[#89632a]">
                needs_review
              </span>
            </div>

            <ol className="mt-5 space-y-1">
              {STEPS.map((step, index) => (
                <li key={step.label} className="relative flex gap-3 pb-3 last:pb-0">
                  {index < STEPS.length - 1 ? (
                    <span aria-hidden="true" className="absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-px bg-surface-line" />
                  ) : null}
                  <span
                    className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${STEP_TONE[step.status]}`}
                  >
                    {step.status === 'done' ? '✓' : index + 1}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className={`text-[13px] font-medium ${step.status === 'next' ? 'text-ink-faint' : 'text-ink-strong'}`}>
                      {step.label}
                      {step.computed ? (
                        <span className="ml-2 rounded bg-notion-blue-bg px-1.5 py-0.5 text-[10px] font-medium text-notion-blue-fg">computed</span>
                      ) : null}
                    </p>
                    <p className="truncate font-mono text-[11px] text-ink-faint">{step.detail}</p>
                    {step.status === 'waiting' ? (
                      <div className="mt-2 flex gap-2">
                        <span className="rounded-md bg-notion-green-fg px-2.5 py-1 text-[11px] font-medium text-white">Approve</span>
                        <span className="rounded-md border border-surface-line px-2.5 py-1 text-[11px] font-medium text-ink-muted">Edit</span>
                        <span className="rounded-md border border-surface-line px-2.5 py-1 text-[11px] font-medium text-ink-muted">Reject</span>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-5 border-t border-surface-line pt-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Built in</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FEATURES.map((feature) => (
                  <span key={feature} className="rounded-full bg-notion-purple-bg px-2.5 py-0.5 text-[11px] font-medium text-notion-purple-fg">
                    {feature}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
