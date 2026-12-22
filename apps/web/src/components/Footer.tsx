import { apiPath } from '../api';
import type { HealthState } from '../lib/useApiHealth';
import { ApiStatus } from './Header';
import { LogoMark } from './icons';

const COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string; external?: boolean }> }> = [
  {
    title: 'Product',
    links: [
      { label: 'Features', href: '#features' },
      { label: 'How it works', href: '#how-it-works' },
      { label: 'Workspace', href: '#workspace' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { label: 'REST API', href: '#developers' },
      { label: 'Health check', href: apiPath('/health'), external: true },
      { label: 'Documents endpoint', href: apiPath('/documents'), external: true },
    ],
  },
];

const FORMATS = ['PDF', 'DOCX', 'PNG', 'JPEG', 'WebP', 'TIFF', 'GIF'];

export function Footer({ health }: { health: HealthState }) {
  return (
    <footer className="border-t border-surface-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <a href="#top" className="flex items-center gap-2.5">
            <LogoMark />
            <span className="text-[15px] font-semibold tracking-tight text-ink-strong">Document Intelligence</span>
          </a>
          <p className="mt-4 max-w-xs text-sm leading-6 text-ink-muted">
            Turn any document into structured, evidence-backed data. Built API-first and domain-independent.
          </p>
        </div>

        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-sm font-semibold text-ink-strong">{column.title}</p>
            <ul className="mt-4 space-y-2.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    {...(link.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                    className="text-sm text-ink-muted transition hover:text-ink-strong"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div>
          <p className="text-sm font-semibold text-ink-strong">Formats</p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {FORMATS.map((format) => (
              <span key={format} className="rounded bg-notion-gray-bg px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                {format}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-surface-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-5 text-xs text-ink-faint sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Document Intelligence · Milestone 1 · Document Core</p>
          <ApiStatus health={health} />
        </div>
      </div>
    </footer>
  );
}
