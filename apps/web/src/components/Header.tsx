import { useEffect, useState } from 'react';
import type { HealthState } from '../lib/useApiHealth';
import { LogoMark } from './icons';

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#developers', label: 'Developers' },
  { href: '/workspace', label: 'Workspace' },
];

export function ApiStatus({ health }: { health: HealthState }) {
  const label = health.state === 'online' ? 'API online' : health.state === 'offline' ? 'API offline' : 'Checking API';
  const dot =
    health.state === 'online'
      ? 'bg-notion-green-fg'
      : health.state === 'offline'
        ? 'bg-notion-red-fg'
        : 'bg-ink-ghost animate-pulse';

  return (
    <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

export function Header({ health }: { health: HealthState }) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 bg-white/85 backdrop-blur transition-[border-color] ${
        scrolled ? 'border-b border-surface-line' : 'border-b border-transparent'
      }`}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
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

        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-1.5 text-sm text-ink transition hover:bg-surface-hover"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <span className="hidden lg:inline-flex">
            <ApiStatus health={health} />
          </span>
          <a
            href="/workspace"
            className="hidden rounded-lg bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-3.5 py-1.5 text-sm font-medium text-white shadow-sm transition hover:brightness-110 sm:inline-flex"
          >
            Open workspace
          </a>
          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="rounded-md p-1.5 text-ink hover:bg-surface-hover md:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path d={menuOpen ? 'M6 6l12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav className="border-t border-surface-line bg-white px-6 py-3 md:hidden">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="block rounded-md px-2 py-2 text-sm text-ink hover:bg-surface-hover"
            >
              {link.label}
            </a>
          ))}
          <div className="px-2 pt-2">
            <ApiStatus health={health} />
          </div>
        </nav>
      ) : null}
    </header>
  );
}
