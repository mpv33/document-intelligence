import { useEffect, useRef, useState, type ReactNode } from 'react';
import { apiPath } from '../api';
import { authApi, useAuthSession } from '../lib/auth';
import { usePath } from '../lib/router';
import type { HealthState } from '../lib/useApiHealth';
import type { AuthSession } from '../types';
import {
  ArrowRightIcon,
  BracesIcon,
  ExternalLinkIcon,
  GridIcon,
  LinkIcon,
  LogoMark,
  SparklesIcon,
  TableIcon,
} from './icons';

export interface HeaderAccount {
  session: AuthSession;
  onLogout: () => void;
}

interface MenuItem {
  href: string;
  label: string;
  description: string;
  icon: ReactNode;
  tone: string;
  external?: boolean;
}

const PRODUCT_ITEMS: MenuItem[] = [
  {
    href: '/demo',
    label: 'Interactive demo',
    description: 'Try a real PDF without signing in',
    icon: <SparklesIcon className="h-4 w-4" />,
    tone: 'bg-notion-blue-bg text-notion-blue-fg',
  },
  {
    href: '/#platform',
    label: 'How it works',
    description: 'From upload to decision in five steps',
    icon: <LinkIcon className="h-4 w-4" />,
    tone: 'bg-notion-pink-bg text-notion-pink-fg',
  },
  {
    href: '/#workspace-preview',
    label: 'Product tour',
    description: 'Follow a document through every step',
    icon: <TableIcon className="h-4 w-4" />,
    tone: 'bg-notion-orange-bg text-notion-orange-fg',
  },
];

const DEVELOPER_ITEMS: MenuItem[] = [
  {
    href: '/developers',
    label: 'SDK & MCP',
    description: 'TypeScript SDK, 7 MCP tools, and use cases',
    icon: <LinkIcon className="h-4 w-4" />,
    tone: 'bg-notion-green-bg text-notion-green-fg',
  },
  {
    href: apiPath('/docs'),
    label: 'API reference',
    description: 'Interactive Swagger UI and OpenAPI spec',
    icon: <BracesIcon className="h-4 w-4" />,
    tone: 'bg-notion-pink-bg text-notion-pink-fg',
    external: true,
  },
  {
    href: '/developer',
    label: 'Developer console',
    description: 'API keys, webhooks, usage, and team',
    icon: <GridIcon className="h-4 w-4" />,
    tone: 'bg-notion-purple-bg text-notion-purple-fg',
  },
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

export function roleLabel(role: AuthSession['role']): string {
  return role === 'org_admin' ? 'Admin' : 'Member';
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : (parts[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

function Avatar({ name, size = 'h-8 w-8' }: { name: string; size?: string }) {
  return (
    <span
      className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2383e2] to-[#6a5bd6] text-[11px] font-semibold text-white`}
    >
      {initials(name)}
    </span>
  );
}

export function SidebarUserProfile({ session, onSignOut }: { session: AuthSession; onSignOut: () => void }) {
  const isSuperAdmin = Boolean(session.isSuperAdmin);
  return (
    <div className="border-t border-surface-line bg-white/70 p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={session.user.name} size="h-7 w-7" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink-strong">
              {isSuperAdmin ? 'Platform Super Admin' : session.org.name}
            </p>
            <p className="truncate text-[11px] text-ink-faint">
              {isSuperAdmin ? 'All organizations' : `${session.user.name} · ${roleLabel(session.role)}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="shrink-0 rounded-md border border-surface-line bg-white px-2.5 py-1 text-xs font-medium text-ink-muted transition hover:border-notion-red-fg/30 hover:bg-notion-red-bg hover:text-notion-red-fg"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 text-ink-faint transition ${open ? 'rotate-180' : ''}`} aria-hidden>
      <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function NavDropdown({ label, items, active, footer }: { label: string; items: MenuItem[]; active: boolean; footer?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        onMouseEnter={() => setOpen(true)}
        className={`inline-flex items-center gap-1 rounded-md px-3 py-2 text-[14px] font-medium transition ${
          active || open ? 'text-ink-strong' : 'text-ink-muted hover:text-ink-strong'
        }`}
      >
        {label}
        <Chevron open={open} />
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-50 pt-2">
          <div role="menu" className="w-[380px] overflow-hidden rounded-xl border border-surface-line bg-white shadow-window">
            <div className="grid gap-0.5 p-2">
              {items.map((item) => (
                <a
                  key={item.label}
                  role="menuitem"
                  href={item.href}
                  target={item.external ? '_blank' : undefined}
                  rel={item.external ? 'noreferrer' : undefined}
                  onClick={() => setOpen(false)}
                  className="group flex items-start gap-3 rounded-lg px-3 py-2.5 transition hover:bg-surface-soft"
                >
                  <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${item.tone}`}>{item.icon}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 text-[13.5px] font-semibold text-ink-strong">
                      {item.label}
                      {item.external ? <ExternalLinkIcon className="h-3 w-3 text-ink-faint" /> : null}
                    </span>
                    <span className="block text-[12.5px] leading-5 text-ink-muted">{item.description}</span>
                  </span>
                </a>
              ))}
            </div>
            {footer ? <div className="border-t border-surface-line bg-surface-soft px-4 py-2.5">{footer}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AccountMenu({ session, health, onLogout }: { session: AuthSession; health: HealthState; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const isSuperAdmin = Boolean(session.isSuperAdmin);

  const links = [
    { href: '/workspace', label: isSuperAdmin ? 'All documents' : 'Workspace' },
    { href: '/developer', label: isSuperAdmin ? 'API keys & webhooks' : session.role === 'org_admin' ? 'Team & API access' : 'API access' },
    { href: '/docs', label: 'Help & docs' },
  ];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-surface-line bg-white py-0.5 pl-0.5 pr-2 shadow-sm transition hover:bg-surface-soft"
      >
        <Avatar name={session.user.name} />
        <span className="hidden max-w-[140px] truncate text-[13px] font-medium text-ink-strong lg:block">
          {isSuperAdmin ? 'Super admin' : session.org.name}
        </span>
        <Chevron open={open} />
      </button>

      {open ? (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-xl border border-surface-line bg-white shadow-window">
          <div className="flex items-center gap-3 border-b border-surface-line px-4 py-3">
            <Avatar name={session.user.name} size="h-10 w-10" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink-strong">{session.user.name}</p>
              {session.user.email ? <p className="truncate text-xs text-ink-muted">{session.user.email}</p> : null}
              <p
                className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isSuperAdmin ? 'bg-notion-purple-bg text-notion-purple-fg' : 'bg-surface-soft text-ink-muted'
                }`}
              >
                {isSuperAdmin ? 'Super admin · All organizations' : `${session.org.name} · ${roleLabel(session.role)}`}
              </p>
            </div>
          </div>
          <div className="p-1.5">
            {links.map((link) => (
              <a
                key={link.href}
                role="menuitem"
                href={link.href}
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-2 text-[13.5px] text-ink hover:bg-surface-hover"
              >
                {link.label}
              </a>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-surface-line px-4 py-2.5">
            <ApiStatus health={health} />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="rounded-md px-2 py-1 text-[13px] font-medium text-notion-red-fg hover:bg-notion-red-bg"
            >
              Sign out
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function Header({ health }: { health: HealthState; account?: HeaderAccount }) {
  const path = usePath();
  const { session, loading } = useAuthSession();
  const onWorkspace = path === '/workspace' || path.startsWith('/workspace/');
  const onConsole = isRoute(path, '/developer');
  const onDocs = isRoute(path, '/docs');
  const onDevelopers = isRoute(path, '/developers');
  const onLanding = path === '/' || path === '';
  const onDemo = path === '/demo' || path.startsWith('/demo/');
  const onAppRoute = onWorkspace || onConsole || onDemo;

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  async function logout() {
    await authApi.logout().catch(() => undefined);
    window.location.assign('/');
  }

  const appLinks = [
    { href: onDemo ? '/demo' : '/workspace', label: 'Workspace', active: onWorkspace || onDemo },
    { href: '/developer', label: 'Console', active: onConsole },
    { href: '/docs', label: 'Docs', active: onDocs },
  ];

  const solid = !onLanding || scrolled || menuOpen;

  return (
    <header
      className={`sticky top-0 z-40 shrink-0 transition-[background-color,border-color,box-shadow] ${
        solid ? 'border-b border-surface-line bg-white/90 shadow-[0_1px_12px_rgba(15,23,42,0.05)] backdrop-blur-md' : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className={`${onAppRoute ? 'px-4 lg:px-6' : 'mx-auto max-w-6xl px-6'} flex h-16 items-center gap-6`}>
        <a href="/" className="flex shrink-0 items-center gap-2.5" onClick={() => setMenuOpen(false)}>
          <LogoMark />
          <span className="text-[15px] font-semibold tracking-tight text-ink-strong">Document Intelligence</span>
        </a>

        {onAppRoute ? (
          <>
            <span className="hidden h-6 w-px bg-surface-line md:block" />
            <nav className="hidden h-16 items-stretch gap-1 md:flex">
              {appLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={item.active ? 'page' : undefined}
                  className={`relative inline-flex items-center px-3 text-[14px] font-medium transition ${
                    item.active ? 'text-ink-strong' : 'text-ink-muted hover:text-ink-strong'
                  }`}
                >
                  {item.label}
                  {item.active ? <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand" /> : null}
                </a>
              ))}
            </nav>
          </>
        ) : (
          <nav className="hidden items-center gap-0.5 md:flex">
            <NavDropdown
              label="Product"
              items={PRODUCT_ITEMS}
              active={onLanding}
              footer={
                <a href="/workspace" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline">
                  Try it with your own document
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </a>
              }
            />
            <NavDropdown
              label="Developers"
              items={DEVELOPER_ITEMS}
              active={onDevelopers || onConsole}
              footer={<ApiStatus health={health} />}
            />
            <a
              href="/docs"
              aria-current={onDocs ? 'page' : undefined}
              className={`rounded-md px-3 py-2 text-[14px] font-medium transition ${onDocs ? 'text-ink-strong' : 'text-ink-muted hover:text-ink-strong'}`}
            >
              Docs
            </a>
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2">
          {onAppRoute ? (
            <span className="mr-1 hidden rounded-full border border-surface-line bg-white px-2.5 py-1 lg:inline-flex">
              <ApiStatus health={health} />
            </span>
          ) : null}

          {loading ? (
            <span className="h-8 w-24 animate-pulse rounded-full bg-surface-sidebar" />
          ) : session ? (
            <>
              {!onAppRoute ? (
                <a
                  href="/workspace"
                  className="hidden items-center gap-1.5 rounded-lg bg-ink-strong px-3.5 py-2 text-[13.5px] font-medium text-white shadow-sm transition hover:bg-ink sm:inline-flex"
                >
                  Open workspace
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </a>
              ) : null}
              <AccountMenu session={session} health={health} onLogout={() => void logout()} />
            </>
          ) : onAppRoute && !onDemo ? null : (
            <>
              <a href="/workspace" className="hidden rounded-lg px-3 py-2 text-[13.5px] font-medium text-ink hover:bg-surface-hover sm:inline-flex">
                Sign in
              </a>
              <a
                href="/workspace?signup=1"
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink-strong px-3.5 py-2 text-[13.5px] font-medium text-white shadow-sm transition hover:bg-ink"
              >
                Get started
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            </>
          )}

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
        <nav className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-surface-line bg-white px-6 pb-5 pt-3 md:hidden">
          {onAppRoute ? (
            appLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`block rounded-md px-2 py-2.5 text-[15px] ${item.active ? 'bg-brand-soft font-medium text-brand' : 'text-ink hover:bg-surface-hover'}`}
              >
                {item.label}
              </a>
            ))
          ) : (
            <>
              <MobileGroup title="Product" items={PRODUCT_ITEMS} onNavigate={() => setMenuOpen(false)} />
              <MobileGroup title="Developers" items={DEVELOPER_ITEMS} onNavigate={() => setMenuOpen(false)} />
            </>
          )}
          <div className="mt-4 flex items-center justify-between border-t border-surface-line px-2 pt-4">
            <ApiStatus health={health} />
            {session ? (
              <button type="button" onClick={() => void logout()} className="text-sm font-medium text-notion-red-fg">
                Sign out
              </button>
            ) : (
              <a href="/workspace" className="text-sm font-medium text-ink">
                Sign in
              </a>
            )}
          </div>
        </nav>
      ) : null}
    </header>
  );
}

function MobileGroup({ title, items, onNavigate }: { title: string; items: MenuItem[]; onNavigate: () => void }) {
  return (
    <div className="py-2">
      <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{title}</p>
      {items.map((item) => (
        <a
          key={item.label}
          href={item.href}
          target={item.external ? '_blank' : undefined}
          rel={item.external ? 'noreferrer' : undefined}
          onClick={onNavigate}
          className="flex items-center gap-3 rounded-md px-2 py-2 text-[15px] text-ink hover:bg-surface-hover"
        >
          <span className={`inline-flex h-7 w-7 items-center justify-center rounded-md ${item.tone}`}>{item.icon}</span>
          {item.label}
        </a>
      ))}
    </div>
  );
}
