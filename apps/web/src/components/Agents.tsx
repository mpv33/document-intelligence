import { ArrowRightIcon } from './icons';
import { GradientText, SectionHeading } from './Section';

const AGENTS = ['Understanding', 'Classification', 'Extraction', 'Anomaly', 'Completeness', 'Consistency', 'Findings'];

const STEPS: Array<{ label: string; detail: string; status: 'done' | 'waiting' | 'next'; parallel?: boolean }> = [
  { label: 'Document understanding', detail: 'get_document · 3 pages', status: 'done' },
  { label: 'Classify · Extract · Anomaly', detail: '3 agents · 1.8 s', status: 'done', parallel: true },
  { label: 'Completeness & consistency', detail: '2 findings · risk gate triggered', status: 'done' },
  { label: 'Human approval', detail: 'Waiting for reviewer', status: 'waiting' },
  { label: 'Compile audit findings', detail: 'Runs after approval', status: 'next' },
];

const STEP_TONE = {
  done: 'bg-notion-green-fg text-white',
  waiting: 'bg-notion-yellow-fg text-white animate-pulse',
  next: 'bg-surface-line text-ink-faint',
} as const;

const POINTS = [
  { title: 'Workflow presets', body: 'Full document audit, quick triage, and human-reviewed extraction.' },
  { title: 'Parallel and conditional steps', body: 'Agents fan out, retry on failure, and branch on risk.' },
  { title: 'Human in the loop', body: 'Checkpoints pause the run until a reviewer approves or rejects it.' },
  { title: 'Full traceability', body: 'Every tool call is logged with its input, output, and latency.' },
];

export function Agents() {
  return (
    <section id="agents" className="scroll-mt-16 bg-gradient-to-b from-white via-notion-purple-bg/40 to-white py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Step 04 · Automate"
            tone="bg-notion-purple-bg text-notion-purple-fg"
            title={
              <>
                Agents that run the <GradientText>whole review</GradientText>.
              </>
            }
            description="Specialist AI agents split the work, check each other, and stop for a person when the risk is high."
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
            href="/workspace"
            className="mt-8 inline-flex items-center gap-2 rounded-lg bg-ink-strong px-4 py-2 text-sm font-medium text-white transition hover:bg-ink"
          >
            Run an agent workflow
            <ArrowRightIcon className="h-4 w-4" />
          </a>
        </div>

        <div className="rounded-3xl bg-gradient-to-br from-[#9065b0] to-[#2383e2] p-[2px] shadow-window">
          <div className="rounded-[22px] bg-white p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-ink-strong">Full document audit</p>
                <p className="font-mono text-[11px] text-ink-faint">agrun_7c2e · invoice-2026-04.pdf</p>
              </div>
              <span className="rounded-full bg-notion-yellow-bg px-2.5 py-0.5 text-[11px] font-medium text-[#89632a]">
                waiting_approval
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
                      {step.parallel ? (
                        <span className="ml-2 rounded bg-notion-blue-bg px-1.5 py-0.5 text-[10px] font-medium text-notion-blue-fg">parallel</span>
                      ) : null}
                    </p>
                    <p className="truncate font-mono text-[11px] text-ink-faint">{step.detail}</p>
                    {step.status === 'waiting' ? (
                      <div className="mt-2 flex gap-2">
                        <span className="rounded-md bg-notion-green-fg px-2.5 py-1 text-[11px] font-medium text-white">Approve &amp; resume</span>
                        <span className="rounded-md border border-surface-line px-2.5 py-1 text-[11px] font-medium text-ink-muted">Reject</span>
                      </div>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-5 border-t border-surface-line pt-4">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Specialist agents</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {AGENTS.map((agent) => (
                  <span key={agent} className="rounded-full bg-notion-purple-bg px-2.5 py-0.5 text-[11px] font-medium text-notion-purple-fg">
                    {agent}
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
