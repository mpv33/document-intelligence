import { SectionHeading } from './Section';

const STEPS = [
  { title: 'Upload', description: 'Drop a PDF, DOCX, or image up to 25 MB.', badge: 'bg-notion-blue-fg' },
  { title: 'Process', description: 'Eight stages run automatically. Partial results are always kept.', badge: 'bg-notion-purple-fg' },
  { title: 'Inspect', description: 'Browse pages, tables, and evidence, or grab the JSON.', badge: 'bg-notion-orange-fg' },
];

const PIPELINE: Array<{ label: string; tone: string }> = [
  { label: 'Ingestion', tone: 'bg-notion-gray-bg text-notion-gray-fg' },
  { label: 'Detection', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
  { label: 'Parsing', tone: 'bg-notion-brown-bg text-notion-brown-fg' },
  { label: 'Scan detection', tone: 'bg-notion-yellow-bg text-notion-yellow-fg' },
  { label: 'OCR', tone: 'bg-notion-purple-bg text-notion-purple-fg' },
  { label: 'Layout', tone: 'bg-notion-green-bg text-notion-green-fg' },
  { label: 'Evidence', tone: 'bg-notion-pink-bg text-notion-pink-fg' },
  { label: 'Normalization', tone: 'bg-notion-orange-bg text-notion-orange-fg' },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-14 bg-gradient-to-b from-surface-soft to-white py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="How it works"
          tone="bg-notion-purple-bg text-notion-purple-fg"
          title="Three steps. Any document."
        />

        <ol className="relative mt-14 grid gap-8 md:grid-cols-3">
          <span
            aria-hidden="true"
            className="absolute left-[16%] right-[16%] top-6 hidden h-0.5 bg-gradient-to-r from-notion-blue-fg via-notion-purple-fg to-notion-orange-fg opacity-30 md:block"
          />
          {STEPS.map((step, index) => (
            <li key={step.title} className="relative text-center">
              <span
                className={`relative mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full text-lg font-bold text-white shadow-window ${step.badge}`}
              >
                {index + 1}
              </span>
              <h3 className="mt-5 text-xl font-semibold text-ink-strong">{step.title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-[15px] leading-6 text-ink-muted">{step.description}</p>
            </li>
          ))}
        </ol>

        <div className="mx-auto mt-14 flex max-w-4xl flex-wrap items-center justify-center gap-2">
          {PIPELINE.map((stage, index) => (
            <span key={stage.label} className={`rounded-full px-3 py-1 text-[13px] font-medium ${stage.tone}`}>
              <span className="mr-1.5 opacity-60">{index + 1}</span>
              {stage.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
