import { useState, type ReactNode } from 'react';
import { ArrowRightIcon, DocumentIcon, SearchIcon, ShieldCheckIcon, TextIcon } from './icons';
import { GradientText, Reveal, SectionHeading } from './Section';

type SolutionId = 'finance' | 'legal' | 'hr' | 'compliance';

const SOLUTIONS: Array<{
  id: SolutionId;
  team: string;
  icon: ReactNode;
  tone: string;
  documents: string;
  pain: string;
  outcome: string;
  fields: Array<{ name: string; value: string; confidence: number }>;
  checks: Array<{ label: string; ok: boolean }>;
}> = [
  {
    id: 'finance',
    team: 'Finance & AP',
    icon: <DocumentIcon className="h-4 w-4" />,
    tone: 'bg-notion-blue-fg',
    documents: 'Invoices, receipts, purchase orders, bank statements',
    pain: 'Manual invoice entry and billing mistakes caught too late.',
    outcome: 'Approve clean totals in seconds — math verified by code before payout.',
    fields: [
      { name: 'Vendor', value: 'Acme Ltd', confidence: 98 },
      { name: 'Total amount', value: '4,820.00', confidence: 96 },
      { name: 'Due date', value: '2027-01-15', confidence: 74 },
    ],
    checks: [
      { label: 'Line items add up to the total', ok: true },
      { label: 'A purchase order number is present', ok: false },
    ],
  },
  {
    id: 'legal',
    team: 'Legal & procurement',
    icon: <TextIcon className="h-4 w-4" />,
    tone: 'bg-notion-purple-fg',
    documents: 'Contracts, MSAs, NDAs, amendments',
    pain: 'Slow contract reviews that miss renewal traps and notice deadlines.',
    outcome: 'Spot risky clauses fast — every flag links straight to the page.',
    fields: [
      { name: 'Parties', value: 'Acme Ltd, Globex', confidence: 97 },
      { name: 'Renewal term', value: '12 months', confidence: 91 },
      { name: 'Notice period', value: '30 days', confidence: 68 },
    ],
    checks: [
      { label: 'End date is after the effective date', ok: true },
      { label: 'Notice period is at least 60 days', ok: false },
    ],
  },
  {
    id: 'hr',
    team: 'HR & recruiting',
    icon: <SearchIcon className="h-4 w-4" />,
    tone: 'bg-notion-orange-fg',
    documents: 'Resumes, offer letters, employee forms',
    pain: 'Hours lost copying candidate details from resumes into your ATS.',
    outcome: 'Structured candidate data ready for your ATS, with gaps flagged automatically.',
    fields: [
      { name: 'Full name', value: 'Priya Sharma', confidence: 99 },
      { name: 'Current role', value: 'Senior Engineer', confidence: 93 },
      { name: 'Years of experience', value: '7', confidence: 79 },
    ],
    checks: [
      { label: 'Each job role has start and end dates', ok: true },
      { label: 'At least one contact method is present', ok: true },
    ],
  },
  {
    id: 'compliance',
    team: 'Compliance & KYC',
    icon: <ShieldCheckIcon className="h-4 w-4" />,
    tone: 'bg-notion-green-fg',
    documents: 'IDs, proof of address, onboarding forms, scans',
    pain: 'Manual ID checks with no audit trail of who approved what.',
    outcome: 'Faster KYC sign-off — scans read automatically, edge cases approved by humans.',
    fields: [
      { name: 'Document number', value: 'X1234567', confidence: 95 },
      { name: 'Date of birth', value: '1990-04-12', confidence: 88 },
      { name: 'Expiry date', value: '2031-08-30', confidence: 71 },
    ],
    checks: [
      { label: 'Document is not expired', ok: true },
      { label: 'Name matches the application form', ok: false },
    ],
  },
];

function confidenceTone(pct: number): string {
  if (pct >= 85) return 'bg-notion-green-bg text-notion-green-fg';
  if (pct >= 60) return 'bg-notion-orange-bg text-notion-orange-fg';
  return 'bg-notion-red-bg text-notion-red-fg';
}

export function Solutions() {
  const [activeId, setActiveId] = useState<SolutionId>('finance');
  const active = SOLUTIONS.find((s) => s.id === activeId) ?? SOLUTIONS[0]!;
  const toApprove = active.fields.filter((f) => f.confidence < 85).length;

  return (
    <section id="solutions" className="relative scroll-mt-16 border-b border-surface-line bg-surface-soft py-20">
      <div className="relative mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="Built for your team"
          tone="bg-notion-purple-bg text-notion-purple-fg"
          title={
            <>
              Whatever lands in your inbox, <GradientText>it’s handled.</GradientText>
            </>
          }
          description="Pick your team to see what gets extracted, checked, and sent for review."
        />

        <div className="mt-10 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Teams">
          {SOLUTIONS.map((s) => {
            const selected = s.id === activeId;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveId(s.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                  selected ? 'bg-ink-strong text-white shadow-sm' : 'border border-surface-line bg-white text-ink-muted hover:text-ink-strong'
                }`}
              >
                <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-white ${s.tone}`}>{s.icon}</span>
                {s.team}
              </button>
            );
          })}
        </div>

        <Reveal>
        <div
          key={active.id}
          className="animate-fade-up mt-8 grid gap-6 rounded-3xl border border-surface-line bg-white p-6 shadow-window lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:p-8"
        >
          <div className="flex flex-col">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Documents</p>
            <p className="mt-1 text-sm text-ink-strong">{active.documents}</p>

            <div className="mt-6 space-y-3">
              <div className="rounded-2xl bg-notion-red-bg/60 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-notion-red-fg">Before</p>
                <p className="mt-1 text-[15px] leading-6 text-ink">{active.pain}</p>
              </div>
              <div className="rounded-2xl bg-notion-green-bg/70 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-notion-green-fg">Outcome</p>
                <p className="mt-1 text-[15px] leading-6 text-ink">{active.outcome}</p>
              </div>
            </div>

            <a
              href="/workspace?signup=1"
              className="mt-6 inline-flex items-center gap-2 self-start rounded-lg bg-ink-strong px-4 py-2 text-sm font-medium text-white transition hover:bg-ink"
            >
              Try it with your own file
              <ArrowRightIcon className="h-4 w-4" />
            </a>
          </div>

          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-surface-line">
              <div className="flex items-center justify-between border-b border-surface-line bg-surface-soft px-4 py-2.5">
                <p className="text-xs font-semibold text-ink-strong">Custom fields</p>
                {toApprove > 0 ? (
                  <span className="rounded-full bg-notion-orange-bg px-2 py-0.5 text-[11px] font-medium text-notion-orange-fg">
                    {toApprove} to approve
                  </span>
                ) : (
                  <span className="rounded-full bg-notion-green-bg px-2 py-0.5 text-[11px] font-medium text-notion-green-fg">All confident</span>
                )}
              </div>
              <ul className="divide-y divide-surface-line">
                {active.fields.map((f) => (
                  <li key={f.name} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="w-32 shrink-0 text-ink-muted sm:w-40">{f.name}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink-strong">{f.value}</span>
                    <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-surface-sidebar sm:block">
                      <span
                        className={`block h-full rounded-full ${f.confidence >= 85 ? 'bg-notion-green-fg' : 'bg-notion-orange-fg'}`}
                        style={{ width: `${f.confidence}%` }}
                      />
                    </span>
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${confidenceTone(f.confidence)}`}>{f.confidence}%</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="overflow-hidden rounded-2xl border border-surface-line">
              <div className="border-b border-surface-line bg-surface-soft px-4 py-2.5">
                <p className="text-xs font-semibold text-ink-strong">AI audit</p>
              </div>
              <ul className="divide-y divide-surface-line">
                {active.checks.map((c) => (
                  <li key={c.label} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                        c.ok ? 'bg-notion-green-fg' : 'bg-notion-orange-fg'
                      }`}
                    >
                      {c.ok ? '✓' : '!'}
                    </span>
                    <span className="flex-1 text-ink">{c.label}</span>
                    <span className={`text-[11px] font-medium ${c.ok ? 'text-notion-green-fg' : 'text-notion-orange-fg'}`}>
                      {c.ok ? 'Passed' : 'Needs review'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        </Reveal>
      </div>
    </section>
  );
}
