import type { ReactNode } from 'react';
import { BracesIcon, LinkIcon, ScanIcon, SearchIcon, TableIcon, TextIcon } from './icons';
import { SectionHeading } from './Section';

const FEATURES: Array<{ title: string; description: string; icon: ReactNode; card: string; tile: string }> = [
  {
    title: 'Detects any format',
    description: 'PDF, DOCX, and images, identified from their bytes.',
    icon: <SearchIcon className="h-5 w-5" />,
    card: 'bg-notion-blue-bg',
    tile: 'bg-notion-blue-fg',
  },
  {
    title: 'Reads text and metadata',
    description: 'Titles, authors, page counts, and every line of text.',
    icon: <TextIcon className="h-5 w-5" />,
    card: 'bg-notion-orange-bg',
    tile: 'bg-notion-orange-fg',
  },
  {
    title: 'OCR for scans',
    description: 'Image-only pages are found and read automatically.',
    icon: <ScanIcon className="h-5 w-5" />,
    card: 'bg-notion-purple-bg',
    tile: 'bg-notion-purple-fg',
  },
  {
    title: 'Tables and layout',
    description: 'Headings, lists, and tables rebuilt into structure.',
    icon: <TableIcon className="h-5 w-5" />,
    card: 'bg-notion-green-bg',
    tile: 'bg-notion-green-fg',
  },
  {
    title: 'Evidence built in',
    description: 'Every value links back to its page and position.',
    icon: <LinkIcon className="h-5 w-5" />,
    card: 'bg-notion-pink-bg',
    tile: 'bg-notion-pink-fg',
  },
  {
    title: 'One JSON model',
    description: 'Every format comes out in the same clean shape.',
    icon: <BracesIcon className="h-5 w-5" />,
    card: 'bg-notion-yellow-bg',
    tile: 'bg-notion-yellow-fg',
  },
];

export function Features() {
  return (
    <section id="features" className="scroll-mt-14 py-24">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading eyebrow="Features" title="Everything in a document, made usable." />

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <article
              key={feature.title}
              className={`rounded-2xl p-6 transition duration-200 hover:-translate-y-1 hover:shadow-window ${feature.card}`}
            >
              <span className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-white shadow-sm ${feature.tile}`}>
                {feature.icon}
              </span>
              <h3 className="mt-5 text-lg font-semibold text-ink-strong">{feature.title}</h3>
              <p className="mt-1.5 text-[15px] leading-6 text-ink-muted">{feature.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
