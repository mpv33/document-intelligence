import { Fragment, type ReactNode } from 'react';
import { ArrowRightIcon, BracesIcon, ScanIcon, SearchIcon, TableIcon, TextIcon, UploadIcon } from './icons';
import { GradientText, SectionHeading } from './Section';

const STEPS: Array<{
  step: string;
  title: string;
  summary: string;
  points: string[];
  output: string;
  where: string;
  icon: ReactNode;
  tile: string;
  card: string;
}> = [
  {
    step: '01',
    title: 'Extract',
    summary: 'Read every page.',
    points: ['Detect, parse, and OCR scans', 'Layout, tables, and metadata', 'Evidence IDs with page and position'],
    output: 'Pages, tables, evidence',
    where: 'Overview · Extracted',
    icon: <TableIcon className="h-5 w-5" />,
    tile: 'bg-notion-blue-fg',
    card: 'bg-notion-blue-bg',
  },
  {
    step: '02',
    title: 'Custom fields',
    summary: 'Ask for the data you need.',
    points: ['Suggested fields for each document', 'Plain-English prompts, no templates', 'Typed values with confidence'],
    output: 'Typed, cited values',
    where: 'Custom fields',
    icon: <TextIcon className="h-5 w-5" />,
    tile: 'bg-notion-orange-fg',
    card: 'bg-notion-orange-bg',
  },
  {
    step: '03',
    title: 'Audit',
    summary: 'Check it against your rules.',
    points: ['Suggested checks for each document', 'Totals and dates computed by code', 'Accept or dismiss each finding'],
    output: 'Pass or findings',
    where: 'AI audit',
    icon: <SearchIcon className="h-5 w-5" />,
    tile: 'bg-notion-green-fg',
    card: 'bg-notion-green-bg',
  },
  {
    step: '04',
    title: 'Review',
    summary: 'People approve what AI is unsure of.',
    points: ['Under 85% confidence waits for a person', 'Approve, edit, or reject values', 'Every decision is logged'],
    output: 'Approved values',
    where: 'History',
    icon: <ScanIcon className="h-5 w-5" />,
    tile: 'bg-notion-purple-fg',
    card: 'bg-notion-purple-bg',
  },
  {
    step: '05',
    title: 'Integrate',
    summary: 'Send results to your systems.',
    points: ['Signed webhooks for every event', 'REST API and TypeScript SDK', 'MCP server for AI assistants'],
    output: 'Events in your app',
    where: 'Console · Docs',
    icon: <BracesIcon className="h-5 w-5" />,
    tile: 'bg-notion-pink-fg',
    card: 'bg-notion-pink-bg',
  },
];

const SOURCES = ['Workspace upload', 'REST API & SDK', 'AI assistant (MCP)'];
const FORMATS = ['PDF', 'DOCX', 'PNG', 'JPEG', 'WebP', 'TIFF', 'GIF'];
const DESTINATIONS = ['ERP & finance', 'Slack & tickets', 'Your database'];

export function Features() {
  return (
    <section id="platform" className="scroll-mt-16 py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="How it works"
          title={
            <>
              From upload to action, <GradientText>in five steps</GradientText>.
            </>
          }
          description="Each step builds on the one before it, and every result traces back to the page and position it came from."
        />

        {/* Input */}
        <div className="mx-auto mt-14 flex max-w-4xl flex-col items-center gap-3 rounded-2xl border border-dashed border-ink-ghost bg-surface-soft px-5 py-4 md:flex-row md:justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-ink-strong text-white">
              <UploadIcon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink-strong">Start: upload a document</p>
              <p className="text-xs text-ink-muted">{SOURCES.join(' · ')}</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-1">
            {FORMATS.map((f) => (
              <span key={f} className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-ink-muted ring-1 ring-surface-line">
                {f}
              </span>
            ))}
          </div>
        </div>
        <FlowArrow />

        {/* Steps */}
        <ol className="flex flex-col gap-3 lg:flex-row lg:items-stretch lg:gap-0">
          {STEPS.map((step, index) => (
            <Fragment key={step.title}>
              <li className={`flex flex-1 flex-col rounded-2xl p-5 transition duration-200 hover:-translate-y-1 hover:shadow-window ${step.card}`}>
                <div className="flex items-center justify-between">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm ${step.tile}`}>
                    {step.icon}
                  </span>
                  <span className="font-mono text-xs font-semibold text-ink-faint">{step.step}</span>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-ink-strong">{step.title}</h3>
                <p className="mt-0.5 text-sm leading-6 text-ink-muted">{step.summary}</p>
                <ul className="mt-3 flex-1 space-y-1.5 border-t border-black/5 pt-3">
                  {step.points.map((point) => (
                    <li key={point} className="flex gap-2 text-[13px] leading-5 text-ink">
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${step.tile}`} />
                      {point}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 space-y-1.5 rounded-xl bg-white/70 p-2.5 text-[11px]">
                  <p className="flex justify-between gap-2">
                    <span className="text-ink-faint">You get</span>
                    <span className="text-right font-semibold text-ink-strong">{step.output}</span>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span className="text-ink-faint">Where</span>
                    <span className="text-right font-medium text-ink">{step.where}</span>
                  </p>
                </div>
              </li>
              {index < STEPS.length - 1 && (
                <li aria-hidden="true" className="flex items-center justify-center text-ink-ghost lg:w-6">
                  <ArrowRightIcon className="h-4 w-4 rotate-90 lg:rotate-0" />
                </li>
              )}
            </Fragment>
          ))}
        </ol>

        {/* Output */}
        <FlowArrow />
        <div className="mx-auto flex max-w-4xl flex-col items-center gap-3 rounded-2xl bg-ink-strong px-5 py-4 text-white md:flex-row md:justify-between">
          <div>
            <p className="text-sm font-semibold">Result: a decision your systems can act on</p>
            <p className="text-xs text-white/60">Pay the invoice, approve the customer, or flag the contract for review.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {DESTINATIONS.map((d) => (
              <span key={d} className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium ring-1 ring-white/15">
                {d}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function FlowArrow() {
  return (
    <div aria-hidden="true" className="flex justify-center py-2 text-ink-ghost">
      <ArrowRightIcon className="h-4 w-4 rotate-90" />
    </div>
  );
}
