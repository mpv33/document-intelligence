import { Reveal, SectionHeading } from './Section';

const ROWS: Array<{ task: string; manual: string; withUs: string }> = [
  {
    task: 'Getting the data out',
    manual: 'Retype totals, dates, and names into a spreadsheet',
    withUs: 'Ask in plain English and get typed values back',
  },
  {
    task: 'New document layouts',
    manual: 'Build or pay for a template per vendor',
    withUs: 'No templates — AI suggests fields for each document',
  },
  {
    task: 'Knowing it’s right',
    manual: 'Re-read the page to double-check',
    withUs: 'Every value links to its page, with a confidence score',
  },
  {
    task: 'Uncertain values',
    manual: 'Mistakes slip through unnoticed',
    withUs: 'Anything under 85% waits for a person to approve',
  },
  {
    task: 'Checking the math',
    manual: 'Add up line items by hand',
    withUs: 'Totals and date checks calculated by code',
  },
  {
    task: 'Proof of review',
    manual: 'No record of who checked what',
    withUs: 'Every approval and finding decision is logged',
  },
  {
    task: 'Getting it into your systems',
    manual: 'Copy and paste',
    withUs: 'REST API, SDK, signed webhooks, or MCP',
  },
];

export function Comparison() {
  return (
    <section id="compare" className="scroll-mt-16 border-y border-surface-line bg-surface-soft py-20">
      <div className="mx-auto max-w-5xl px-6">
        <SectionHeading
          eyebrow="Why switch"
          title="What changes on day one."
          description="The same invoice, contract, or resume — handled two ways."
        />

        <Reveal className="mt-10 overflow-hidden rounded-2xl border border-surface-line bg-white">
          <div className="grid grid-cols-[1fr_1fr] border-b border-surface-line bg-surface-soft text-xs font-semibold uppercase tracking-wide text-ink-faint md:grid-cols-[0.8fr_1fr_1fr]">
            <span className="hidden px-5 py-3 md:block">Task</span>
            <span className="px-5 py-3">By hand</span>
            <span className="border-l border-surface-line px-5 py-3 text-ink-strong">With Document Intelligence</span>
          </div>
          <ul className="divide-y divide-surface-line">
            {ROWS.map((row) => (
              <li key={row.task} className="grid grid-cols-[1fr_1fr] text-sm md:grid-cols-[0.8fr_1fr_1fr]">
                <span className="col-span-2 px-5 pt-4 font-semibold text-ink-strong md:col-span-1 md:py-4">{row.task}</span>
                <span className="flex items-start gap-2 px-5 py-3 text-ink-muted md:py-4">
                  <span aria-hidden="true" className="mt-0.5 text-ink-ghost">✕</span>
                  {row.manual}
                </span>
                <span className="flex items-start gap-2 border-l border-surface-line px-5 py-3 text-ink-strong md:py-4">
                  <span aria-hidden="true" className="mt-0.5 font-bold text-notion-green-fg">✓</span>
                  {row.withUs}
                </span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
