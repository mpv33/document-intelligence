import { useEffect, useRef, useState } from 'react';
import { DEMO_DOC_ID } from '../lib/demoApi';
import { ArrowRightIcon, BracesIcon, ShieldCheckIcon, SparklesIcon, TextIcon } from './icons';
import { Reveal, SectionHeading } from './Section';

const FRAME_WIDTH = 1280;
const FRAME_HEIGHT = 780;

const VIEWS = [
  {
    id: 'fields',
    label: 'Custom fields',
    icon: SparklesIcon,
    outcome: 'Ask for the values you need. Anything under 85% confidence waits for your approval.',
  },
  {
    id: 'audit',
    label: 'AI audit',
    icon: ShieldCheckIcon,
    outcome: 'Screen the resume against role requirements. Experience and salary limits are calculated by code.',
  },
  {
    id: 'extracted',
    label: 'Extracted content',
    icon: TextIcon,
    outcome: 'Every page, table, and line of text, each linked back to where it came from.',
  },
  {
    id: 'json',
    label: 'Raw JSON',
    icon: BracesIcon,
    outcome: 'The complete result as JSON — the same thing the API returns.',
  },
] as const;

type ViewId = (typeof VIEWS)[number]['id'];

export function ProductShowcase() {
  const [view, setView] = useState<ViewId>('fields');
  const [scale, setScale] = useState(0.7);
  const [loaded, setLoaded] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const active = VIEWS.find((v) => v.id === view)!;
  const src = `/demo/${DEMO_DOC_ID}/${view}`;

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const update = () => {
      if (node.clientWidth > 0) setScale(node.clientWidth / FRAME_WIDTH);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <section id="product" className="scroll-mt-16 bg-white py-20">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="The real product"
          title="Not a mockup. Click around."
          description="This is the live workspace running on a sample candidate resume. Approve a value, run a screening audit, open the JSON."
        />

        <Reveal className="mt-10 flex flex-wrap justify-center gap-2" as="div">
          {VIEWS.map((v) => {
            const selected = v.id === view;
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  setView(v.id);
                  setLoaded(false);
                }}
                aria-pressed={selected}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
                  selected ? 'border-ink-strong bg-ink-strong text-white' : 'border-surface-line bg-white text-ink-muted hover:text-ink-strong'
                }`}
              >
                <Icon className="h-4 w-4" />
                {v.label}
              </button>
            );
          })}
        </Reveal>

        <p className="mx-auto mt-4 max-w-xl text-center text-sm text-ink-muted">{active.outcome}</p>

        <Reveal className="mt-8 overflow-hidden rounded-2xl border border-surface-line bg-white shadow-window">
          <div className="flex items-center gap-3 border-b border-surface-line bg-surface-soft px-4 py-2.5">
            <span className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
            </span>
            <span className="min-w-0 flex-1 truncate rounded-md border border-surface-line bg-white px-3 py-1 text-center font-mono text-[11px] text-ink-faint">
              {window.location.host}
              {src}
            </span>
            <a
              href={src}
              className="hidden shrink-0 items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink-strong sm:inline-flex"
            >
              Open full screen
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </a>
          </div>

          <div ref={frameRef} className="relative hidden w-full overflow-hidden bg-surface-soft md:block" style={{ height: FRAME_HEIGHT * scale }}>
            {!loaded ? (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-ink-faint">Loading the live workspace…</div>
            ) : null}
            <iframe
              key={view}
              src={src}
              title={`Live demo: ${active.label}`}
              loading="lazy"
              onLoad={() => setLoaded(true)}
              className="absolute left-0 top-0 origin-top-left border-0 bg-white"
              style={{ width: FRAME_WIDTH, height: FRAME_HEIGHT, transform: `scale(${scale})` }}
            />
          </div>

          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center md:hidden">
            <p className="text-sm text-ink-muted">The live workspace works best on a larger screen.</p>
            <a href={src} className="inline-flex items-center gap-2 rounded-lg bg-ink-strong px-4 py-2 text-sm font-medium text-white">
              Open the live demo
              <ArrowRightIcon className="h-4 w-4" />
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
