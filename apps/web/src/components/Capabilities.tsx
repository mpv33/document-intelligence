import { BracesIcon, SearchIcon, TextIcon } from './icons';
import { GradientText, Reveal, SectionHeading } from './Section';

const FIELDS: Array<{ name: string; value: string | null; type: string; confidence: number; source: string }> = [
  { name: 'Vendor', value: 'Acme Ltd', type: 'string', confidence: 98, source: 'p.1 · header' },
  { name: 'Total amount', value: '4,820.00', type: 'number', confidence: 96, source: 'p.1 · totals' },
  { name: 'Due date', value: '2027-01-15', type: 'date', confidence: 72, source: 'p.1 · terms' },
  { name: 'Payment terms', value: 'Net 30', type: 'string', confidence: 91, source: 'p.1 · terms' },
  { name: 'PO number', value: null, type: 'string', confidence: 0, source: 'Not in the document' },
];

const APPROVAL_THRESHOLD = 85;

function confidenceTone(pct: number): string {
  if (pct >= APPROVAL_THRESHOLD) return 'bg-notion-green-bg text-notion-green-fg';
  if (pct >= 60) return 'bg-notion-orange-bg text-notion-orange-fg';
  return 'bg-notion-red-bg text-notion-red-fg';
}

const AUDIT_SUGGESTIONS = ['Line items add up to the total', 'Due date is after the invoice date', 'A PO number is present'];

type CheckResult = 'passed' | 'failed' | 'not_applicable';

const CHECKS: Array<{ label: string; result: CheckResult; calculated?: boolean; note?: string }> = [
  { label: 'Line items add up to the total', result: 'passed', calculated: true, note: '4,820.00 = 4,820.00' },
  { label: 'Due date is after the invoice date', result: 'passed', calculated: true, note: '2027-01-15 > 2026-12-16' },
  { label: 'A purchase order number is present', result: 'failed', note: 'No PO reference found' },
  { label: 'Tax is shown when a tax ID is present', result: 'not_applicable' },
];

const RESULT_STYLE: Record<CheckResult, { dot: string; label: string; mark: string }> = {
  passed: { dot: 'bg-notion-green-fg', label: 'Passed', mark: '✓' },
  failed: { dot: 'bg-notion-orange-fg', label: 'Finding', mark: '!' },
  not_applicable: { dot: 'bg-ink-ghost', label: 'N/A', mark: '–' },
};

export function Capabilities() {
  return (
    <section id="capabilities" className="scroll-mt-16 bg-surface-soft py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="Outcomes"
          tone="bg-notion-orange-bg text-notion-orange-fg"
          title={
            <>
              Stop retyping. <GradientText>Catch errors early.</GradientText>
            </>
          }
          description="Get clean data and verified checks from any file — without building templates."
        />

        <div className="mt-14 grid gap-6 lg:grid-cols-2">
          <Reveal as="article" className="flex flex-col rounded-3xl border border-surface-line bg-white p-6 shadow-card transition-shadow duration-300 hover:shadow-window">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-surface-line bg-surface-soft text-ink-strong">
                <TextIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-ink-strong">Custom fields</h3>
                <p className="text-xs text-ink-muted">Suggested prompt → typed values → confidence → approval</p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-surface-line bg-surface-soft p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Suggested for this invoice</p>
              <p className="mt-1 text-sm text-ink-strong">&ldquo;Get the vendor, total amount, due date, payment terms and PO number.&rdquo;</p>
            </div>

            <div className="mt-3 flex items-center justify-between rounded-xl bg-notion-orange-bg px-3 py-2 text-[11px] text-notion-orange-fg">
              <span className="font-semibold">2 fields below 85% confidence need approval</span>
              <span className="flex gap-1">
                {['Approve', 'Edit', 'Reject'].map((a) => (
                  <span key={a} className="rounded border border-notion-orange-fg/30 bg-white px-1.5 py-0.5 text-[10px] font-medium text-ink">
                    {a}
                  </span>
                ))}
              </span>
            </div>

            <div className="mt-3 overflow-hidden rounded-xl border border-surface-line">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-sidebar text-[10px] uppercase tracking-wide text-ink-faint">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Field</th>
                    <th className="px-3 py-2 font-semibold">Value</th>
                    <th className="px-3 py-2 font-semibold">Confidence</th>
                    <th className="hidden px-3 py-2 font-semibold sm:table-cell">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-line">
                  {FIELDS.map((f) => (
                    <tr key={f.name} className={f.confidence < APPROVAL_THRESHOLD ? 'bg-notion-orange-bg/30' : undefined}>
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-ink-strong">{f.name}</span>
                        <span className="ml-1.5 rounded bg-surface-sidebar px-1 font-mono text-[10px] text-ink-faint">{f.type}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        {f.value === null ? (
                          <span className="rounded bg-notion-gray-bg px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">null</span>
                        ) : (
                          <span className="font-semibold text-ink-strong">{f.value}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ${confidenceTone(f.confidence)}`}>
                          {f.confidence}%
                        </span>
                      </td>
                      <td className="hidden px-3 py-2.5 sm:table-cell">
                        <span className={f.value === null ? 'text-ink-faint' : 'rounded bg-notion-blue-bg px-1.5 py-0.5 font-mono text-[10px] text-notion-blue-fg'}>
                          {f.source}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="mt-5 grid gap-2 text-[13px] text-ink sm:grid-cols-3">
              <Point>Never invents a value</Point>
              <Point>Human approval under 85%</Point>
              <Point>Table or JSON, copy in a click</Point>
            </ul>
          </Reveal>

          <Reveal as="article" delay={140} className="flex flex-col rounded-3xl border border-surface-line bg-white p-6 shadow-card transition-shadow duration-300 hover:shadow-window">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-surface-line bg-surface-soft text-ink-strong">
                <SearchIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-semibold text-ink-strong">AI audit</h3>
                <p className="text-xs text-ink-muted">Suggested checks or your own rules → checklist → findings</p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-ink-faint">Suggested for this invoice:</span>
              {AUDIT_SUGGESTIONS.map((t, i) => (
                <span
                  key={t}
                  className={`rounded-md border px-2 py-0.5 text-[11px] ${
                    i === 0 ? 'border-brand bg-brand-soft text-brand' : 'border-surface-line bg-surface-soft text-ink-muted'
                  }`}
                >
                  {t}
                </span>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl bg-notion-orange-bg px-3 py-2.5">
              <span className="text-sm font-semibold text-notion-orange-fg">Needs review</span>
              <span className="text-[11px] text-notion-orange-fg">2 passed · 1 finding · 1 not applicable</span>
            </div>

            <ul className="mt-3 flex-1 divide-y divide-surface-line rounded-xl border border-surface-line">
              {CHECKS.map((c) => {
                const style = RESULT_STYLE[c.result];
                return (
                  <li key={c.label} className="flex items-start gap-3 px-3 py-2.5">
                    <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${style.dot}`}>
                      {style.mark}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs ${c.result === 'not_applicable' ? 'text-ink-faint' : 'text-ink-strong'}`}>{c.label}</p>
                      {c.note && <p className="mt-0.5 font-mono text-[10px] text-ink-muted">{c.note}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {c.calculated && (
                        <span className="rounded bg-notion-purple-bg px-1.5 py-0.5 text-[10px] font-semibold text-notion-purple-fg">Calculated</span>
                      )}
                      {c.result === 'failed' ? (
                        <span className="flex gap-1">
                          <span className="rounded border border-surface-line px-1.5 py-0.5 text-[10px] font-medium text-ink">Accept</span>
                          <span className="rounded border border-surface-line px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">Dismiss</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-ink-faint">{style.label}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <ul className="mt-5 grid gap-2 text-[13px] text-ink sm:grid-cols-3">
              <Point>Math and dates done by code</Point>
              <Point>Evidence on every finding</Point>
              <Point>Accept or dismiss to finish</Point>
            </ul>
          </Reveal>
        </div>

        <div className="mx-auto mt-8 flex max-w-3xl flex-col items-center gap-3 rounded-2xl border border-surface-line bg-white px-5 py-4 sm:flex-row sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-notion-pink-bg text-notion-pink-fg">
              <BracesIcon className="h-4 w-4" />
            </span>
            <p className="text-sm text-ink">
              Both use the same <span className="font-semibold text-ink-strong">extracted JSON</span>, and every run is saved in History.
            </p>
          </div>
          <a href="/demo" className="shrink-0 rounded-lg bg-ink-strong px-3.5 py-2 text-sm font-medium text-white transition hover:bg-ink">
            Try it in the live demo
          </a>
        </div>
      </div>
    </section>
  );
}

function Point({ children }: { children: string }) {
  return (
    <li className="flex items-center gap-2 rounded-lg bg-surface-soft px-2.5 py-2">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
      {children}
    </li>
  );
}
