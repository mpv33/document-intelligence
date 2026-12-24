import { useState } from 'react';
import { ArrowRightIcon } from './icons';
import { Reveal, SectionHeading } from './Section';

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'What files can I upload?',
    a: 'PDF, Word (DOCX), and images (PNG, JPEG, WebP, TIFF, GIF). Scans are read with OCR while keeping tables and layout.',
  },
  {
    q: 'Do I need to set up templates first?',
    a: 'No. AI reads each file and suggests what to extract and check, or you can type your own request in plain English.',
  },
  {
    q: 'What if AI is unsure or misses a value?',
    a: 'Anything under 85% confidence is flagged so a person can approve, edit, or reject it. Missing values return null — never guesses.',
  },
  {
    q: 'How does an AI audit work?',
    a: 'Pick suggested checks or write your own rules. Totals and dates are verified by code, and you accept or dismiss each finding.',
  },
  {
    q: 'Who can see my documents?',
    a: 'Only your organization. Every file is isolated to your team and fingerprinted with SHA-256 for integrity checks.',
  },
  {
    q: 'Can I connect it to my own app?',
    a: 'Yes — via REST API, TypeScript SDK, signed webhooks, or our 7-tool MCP server for AI assistants.',
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="scroll-mt-16 bg-surface-soft py-24">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <SectionHeading
            align="left"
            eyebrow="FAQ"
            tone="bg-notion-gray-bg text-notion-gray-fg"
            title="Questions, answered."
            description="The fastest answer is trying it on a sample document."
          />
          <Reveal delay={120} className="mt-6 flex flex-wrap gap-3">
            <a
              href="/demo"
              className="inline-flex items-center gap-2 rounded-lg bg-ink-strong px-4 py-2 text-sm font-medium text-white transition hover:bg-ink"
            >
              Open the live demo
              <ArrowRightIcon className="h-4 w-4" />
            </a>
            <a
              href="mailto:mateshwari33@gmail.com"
              className="inline-flex rounded-lg border border-surface-line bg-white px-4 py-2 text-sm font-medium text-ink transition hover:bg-surface-sidebar"
            >
              Ask a question
            </a>
          </Reveal>
        </div>

        <Reveal as="ul" delay={80} className="space-y-3">
          {FAQS.map((item, index) => {
            const expanded = open === index;
            return (
              <li
                key={item.q}
                className={`overflow-hidden rounded-2xl border bg-white transition-shadow duration-300 ${
                  expanded ? 'border-brand/30 shadow-card' : 'border-surface-line hover:shadow-card'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : index)}
                  className="flex w-full items-center gap-4 px-5 py-4 text-left"
                >
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold transition ${
                      expanded ? 'bg-brand text-white' : 'bg-surface-sidebar text-ink-muted'
                    }`}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="flex-1 text-[15px] font-semibold text-ink-strong">{item.q}</span>
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-sidebar text-ink-muted transition duration-300 ${
                      expanded ? 'rotate-45 bg-brand-soft text-brand' : ''
                    }`}
                  >
                    +
                  </span>
                </button>
                <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                  <div className="overflow-hidden">
                    <p className="pb-5 pl-16 pr-5 text-[14.5px] leading-7 text-ink-muted">{item.a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
