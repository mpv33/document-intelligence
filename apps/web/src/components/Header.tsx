import { useEffect, useRef, useState } from 'react';
import { usePath } from '../lib/router';
import type { HealthState } from '../lib/useApiHealth';
import type { AuthSession } from '../types';
import { LogoMark } from './icons';

export interface HeaderAccount {
  session: AuthSession;
  onLogout: () => void;
}

const SECTION_LINKS = [
  { id: 'platform', label: 'How it works' },
  { id: 'workspace-preview', label: 'Product tour' },
  { id: 'agents', label: 'Agents' },
];

const PAGE_LINKS = [
  { href: '/developers', label: 'Developers' },
  { href: '/docs', label: 'Docs' },
];

const isRoute = (path: string, href: string) => path === href || path === `${href}/`;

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

function useActiveSection(ids: string[], enabled: boolean) {
  const [active, setActive] = useState<string>();

  useEffect(() => {
    if (!enabled) {
      setActive(undefined);
      return;
    }
    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.set(entry.target.id, entry.intersectionRatio);
          else visible.delete(entry.target.id);
        }
        const next = ids.find((id) => visible.has(id));
        setActive(next);
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: [0, 0.25, 0.5, 1] },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [ids, enabled]);

  return active;
}

const SECTION_IDS = SECTION_LINKS.map((link) => link.id);

export function roleLabel(role: AuthSession['role']): string {
  return role === 'org_admin' ? 'Admin' : 'Member';
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

function AccountMenu({ account }: { account: HeaderAccount }) {
  const { session, onLogout } = account;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2.5 rounded-full border border-surface-line bg-white py-1 pl-1 pr-3 text-left shadow-sm transition hover:bg-surface-hover"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#2383e2] to-[#6a5bd6] text-[11px] font-semibold text-white">
          {initials(session.user.name)}
        </span>
        <span className="hidden min-w-0 sm:block">
          <span className="block max-w-[160px] truncate text-[13px] font-medium leading-4 text-ink-strong">{session.org.name}</span>
          <span className="block max-w-[160px] truncate text-[11px] leading-4 text-ink-faint">{session.user.name}</span>
        </span>
        <svg viewBox="0 0 20 20" className="hidden h-3.5 w-3.5 text-ink-faint sm:block" fill="currentColor" aria-hidden>
          <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-surface-line bg-white shadow-window"
        >
          <div className="border-b border-surface-line px-4 py-3">
            <p className="truncate text-sm font-semibold text-ink-strong">{session.user.name}</p>
            {session.user.email ? <p className="truncate text-xs text-ink-muted">{session.user.email}</p> : null}
            <p
              className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                session.isSuperAdmin ? 'bg-notion-purple-bg text-notion-purple-fg' : 'bg-surface-soft text-ink-muted'
              }`}
            >
              {session.isSuperAdmin ? 'Super admin · All organizations' : `${session.org.name} · ${roleLabel(session.role)}`}
            </p>
          </div>
          <div className="p-1.5">
            <a role="menuitem" href="/workspace" className="block rounded-lg px-3 py-2 text-[13px] text-ink hover:bg-surface-hover">
              {session.isSuperAdmin ? 'All documents' : 'Documents'}
            </a>
            {session.isSuperAdmin ? (
              <a role="menuitem" href="/developer#platform" className="block rounded-lg px-3 py-2 text-[13px] text-ink hover:bg-surface-hover">
                Platform overview
              </a>
            ) : null}
            <a role="menuitem" href="/developer" className="block rounded-lg px-3 py-2 text-[13px] text-ink hover:bg-surface-hover">
              {session.isSuperAdmin ? 'API keys & webhooks' : session.role === 'org_admin' ? 'Team & API access' : 'API access'}
            </a>
            <a role="menuitem" href="/docs" className="block rounded-lg px-3 py-2 text-[13px] text-ink hover:bg-surface-hover">
              Help & docs
            </a>
          </div>
          <div className="border-t border-surface-line p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="block w-full rounded-lg px-3 py-2 text-left text-[13px] font-medium text-notion-red-fg hover:bg-notion-red-bg"
            >
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Header({ health, account }: { health: HealthState; account?: HeaderAccount }) {
  if (account) return <AppHeader account={account} />;
  return <MarketingHeader health={health} />;
}

function AppHeader({ account }: { account: HeaderAccount }) {
  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-surface-line bg-white/95 backdrop-blur">
      <div className="flex h-14 items-center justify-between gap-4 px-4 lg:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <a href="/" className="flex shrink-0 items-center gap-2.5">
            <LogoMark />
            <span className="hidden text-[15px] font-semibold tracking-tight text-ink-strong sm:inline">Document Intelligence</span>
          </a>
          <span className="hidden h-5 w-px bg-surface-line md:block" />
          <a href="/workspace" className="hidden rounded-md px-2 py-1 text-[13px] font-medium text-ink-strong hover:bg-surface-hover md:inline">
            Documents
          </a>
        </div>
        <AccountMenu account={account} />
      </div>
    </header>
  );
}

function MarketingHeader({ health }: { health: HealthState }) {
  const path = usePath();
  const onDeveloper = isRoute(path, '/developer');
  const onWorkspace = path === '/workspace' || path.startsWith('/workspace/');
  const onLanding = path === '/' || path === '';

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const activeSection = useActiveSection(SECTION_IDS, onLanding);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const solidHeader = !onLanding || scrolled || menuOpen;

  return (
    <header
      className={`sticky top-0 z-40 shrink-0 transition-[background-color,border-color,box-shadow] ${
        solidHeader
          ? 'border-b border-surface-line bg-white/95 shadow-[0_1px_12px_rgba(15,15,15,0.04)] backdrop-blur'
          : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-6">
        <a
          href="/"
          onClick={(e) => {
            setMenuOpen(false);
            if (onLanding) {
              e.preventDefault();
              window.history.replaceState(null, '', '/');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          className="flex shrink-0 items-center gap-2.5"
        >
          <LogoMark />
          <span className="text-[15px] font-semibold tracking-tight text-ink-strong">Document Intelligence</span>
        </a>

        <nav className="hidden items-center gap-0.5 rounded-full border border-surface-line bg-white/70 p-1 shadow-card backdrop-blur md:flex">
          {SECTION_LINKS.map((link) => (
            <a
              key={link.id}
              href={`/#${link.id}`}
              className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                activeSection === link.id
                  ? 'bg-ink-strong text-white'
                  : 'text-ink-muted hover:bg-surface-hover hover:text-ink-strong'
              }`}
            >
              {link.label}
            </a>
          ))}
          {PAGE_LINKS.map((link) => {
            const current = isRoute(path, link.href);
            return (
              <a
                key={link.href}
                href={link.href}
                aria-current={current ? 'page' : undefined}
                className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                  current ? 'bg-ink-strong text-white' : 'text-ink-muted hover:bg-surface-hover hover:text-ink-strong'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <span className="mr-2 hidden xl:inline-flex">
            <ApiStatus health={health} />
          </span>
          <a
            href="/developer"
            aria-current={onDeveloper ? 'page' : undefined}
            className={`hidden rounded-lg px-3 py-1.5 text-sm font-medium transition lg:inline-flex ${
              onDeveloper ? 'bg-surface-hover text-ink-strong' : 'text-ink hover:bg-surface-hover'
            }`}
          >
            Console
          </a>
          <a
            href="/workspace"
            aria-current={onWorkspace ? 'page' : undefined}
            className={`hidden rounded-lg px-3.5 py-1.5 text-sm font-medium shadow-sm transition sm:inline-flex ${
              onWorkspace ? 'bg-brand text-white hover:brightness-110' : 'bg-ink-strong text-white hover:bg-ink'
            }`}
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
        <nav className="border-t border-surface-line bg-white px-6 pb-5 pt-3 md:hidden">
          {SECTION_LINKS.map((link) => (
            <a
              key={link.id}
              href={`/#${link.id}`}
              onClick={() => setMenuOpen(false)}
              className="block rounded-md px-2 py-2.5 text-[15px] text-ink hover:bg-surface-hover"
            >
              {link.label}
            </a>
          ))}
          {PAGE_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className="block rounded-md px-2 py-2.5 text-[15px] text-ink hover:bg-surface-hover"
            >
              {link.label}
            </a>
          ))}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              href="/developer"
              onClick={() => setMenuOpen(false)}
              className="rounded-lg border border-surface-line px-3 py-2 text-center text-sm font-medium text-ink"
            >
              Console
            </a>
            <a
              href="/workspace"
              onClick={() => setMenuOpen(false)}
              className="rounded-lg bg-ink-strong px-3 py-2 text-center text-sm font-medium text-white"
            >
              Open workspace
            </a>
          </div>
          <div className="px-2 pt-4">
            <ApiStatus health={health} />
          </div>
        </nav>
      ) : null}
    </header>
  );
}
