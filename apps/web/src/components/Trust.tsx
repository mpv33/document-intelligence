import type { ReactNode } from 'react';
import { ActivityIcon, EyeIcon, LinkIcon, SearchIcon, ShieldCheckIcon, SparklesIcon } from './icons';
import { Reveal, SectionHeading } from './Section';

const PILLARS: Array<{ title: string; body: string; icon: ReactNode }> = [
  { title: 'Every value has a source', body: 'Answers link to their page. Missing values come back as null, never guessed.', icon: <LinkIcon className="h-4 w-4" /> },
  { title: 'People approve unsure values', body: 'Under 85% confidence, a person approves, edits, or rejects.', icon: <EyeIcon className="h-4 w-4" /> },
  { title: 'Math is done by code', body: 'Totals and date checks are calculated, not predicted.', icon: <ActivityIcon className="h-4 w-4" /> },
  { title: 'Tamper-evident files', body: 'Each upload gets a SHA-256 fingerprint you can re-check anytime.', icon: <ShieldCheckIcon className="h-4 w-4" /> },
  { title: 'Private to your team', body: 'Files and results stay in your organization, with admin and member roles.', icon: <SearchIcon className="h-4 w-4" /> },
  { title: 'Access you control', body: 'Scoped API keys, rate limits, and signed webhooks.', icon: <SparklesIcon className="h-4 w-4" /> },
];

export function Trust() {
  return (
    <section id="trust" className="scroll-mt-16 bg-white py-20">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <SectionHeading
          align="left"
          eyebrow="Trust & accuracy"
          title="AI you can check, not just believe."
          description="Built so your team can sign off on the result, not just hope it’s right."
        />

        <Reveal as="ul" className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {PILLARS.map((p) => (
            <li key={p.title} className="flex gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-surface-line bg-surface-soft text-ink-strong">
                {p.icon}
              </span>
              <div>
                <h3 className="text-[15px] font-semibold text-ink-strong">{p.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-muted">{p.body}</p>
              </div>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
