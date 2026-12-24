import { apiPath } from '../api';
import type { HealthState } from '../lib/useApiHealth';
import { ApiStatus } from './Header';
import { LogoMark } from './icons';

const COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string; external?: boolean }> }> = [
  {
    title: 'Product',
    links: [
      { label: 'Workspace', href: '/workspace' },
      { label: 'Developer platform', href: '/developers' },
    ],
  },
  {
    title: 'Developers',
    links: [
      { label: 'Developer docs', href: '/docs' },
      { label: 'Developer console', href: '/developer' },
      { label: 'API reference', href: apiPath('/docs'), external: true },
    ],
  },
  {
    title: 'Connect',
    links: [
      {
        label: 'LinkedIn',
        href: 'https://www.linkedin.com/in/mateshwari-verma-a41143168/',
        external: true,
      },
      { label: 'Website', href: 'https://www.interviewpro.info/', external: true },
      { label: 'mateshwari33@gmail.com', href: 'mailto:mateshwari33@gmail.com' },
    ],
  },
];

export function Footer({ health }: { health: HealthState }) {
  return (
    <footer className="border-t border-surface-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.history.replaceState(null, '', '/');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5"
          >
            <LogoMark />
            <span className="text-[15px] font-semibold tracking-tight text-ink-strong">Document Intelligence</span>
          </a>
          <p className="mt-4 max-w-xs text-sm leading-6 text-ink-muted">
            Raw JSON, custom fields, and AI audits for any document, with evidence for every value.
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
      </div>

      <div className="border-t border-surface-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-5 text-xs text-ink-faint sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Document Intelligence</p>
          <ApiStatus health={health} />
        </div>
      </div>
    </footer>
  );
}
