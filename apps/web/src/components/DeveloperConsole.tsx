import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { API_BASE } from '../api';
import {
  DeveloperApiError,
  createEndpoint,
  createKey,
  deleteEndpoint,
  getPlatformAdminOverview,
  getUsage,
  listDeliveries,
  listEndpoints,
  listEventTypes,
  listKeys,
  revokeKey,
  rotateKey,
  testEndpoint,
} from '../developerApi';
import { authApi, useAuthSession } from '../lib/auth';
import { formatBytes, formatDate } from '../lib/format';
import { StatusTag } from '../lib/status';
import type { HealthState } from '../lib/useApiHealth';
import type {
  ApiKeyRecord,
  ApiKeyScope,
  ApiKeyUsage,
  AuthSession,
  OrgInvite,
  OrgMemberSummary,
  OrgRole,
  PlatformAdminOverview,
  PlatformEventType,
  WebhookDeliveryRecord,
  WebhookEndpointRecord,
} from '../types';
import { AuthGate } from './AuthGate';
import { CodeBlock } from './CodeBlock';
import { ApiStatus, Header } from './Header';
import { ArrowRightIcon, BracesIcon, LinkIcon, SearchIcon, SpinnerIcon } from './icons';

const API_URL = `${API_BASE || window.location.origin}/api/v1`;
const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(API_URL).hostname);

type Tab = 'overview' | 'keys' | 'webhooks' | 'usage' | 'team' | 'platform';
const TABS: Tab[] = ['overview', 'keys', 'webhooks', 'usage', 'team', 'platform'];

const SCOPES: Array<{ scope: ApiKeyScope; title: string; body: string }> = [
  { scope: 'read', title: 'Read', body: 'List and fetch documents, results, audits, and agent runs.' },
  { scope: 'write', title: 'Write', body: 'Upload files, run AI, audits, and agents, and approve runs.' },
  { scope: 'admin', title: 'Admin', body: 'Manage keys and usage. Includes read and write.' },
];

const KEY_PRESETS: Array<{ label: string; name: string; scopes: ApiKeyScope[] }> = [
  { label: 'Backend service', name: 'Backend service', scopes: ['read', 'write'] },
  { label: 'Read-only analytics', name: 'Analytics (read-only)', scopes: ['read'] },
  { label: 'MCP assistant', name: 'MCP assistant', scopes: ['read', 'write'] },
];

const EVENT_HINT: Record<PlatformEventType, string> = {
  'document.processed': 'Extraction finished',
  'document.failed': 'Processing failed',
  'audit.completed': 'Audit run finished',
  'agent.run.waiting_approval': 'Run paused for a reviewer',
  'agent.run.completed': 'Agent run finished',
  'agent.run.failed': 'Agent run failed',
  'webhook.test': 'Manual test delivery',
};

const inputClass =
  'w-full rounded-lg border border-surface-line bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-ghost focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-soft';
const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink-strong px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-line bg-white px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-sidebar disabled:opacity-50';
const btnDanger =
  'inline-flex items-center justify-center rounded-lg border border-notion-red-fg/25 bg-white px-3 py-1.5 text-xs font-medium text-notion-red-fg transition hover:bg-notion-red-bg disabled:opacity-50';

const DELIVERY_TONE: Record<WebhookDeliveryRecord['status'], string> = {
  pending: 'bg-notion-yellow-bg text-[#89632a]',
  succeeded: 'bg-notion-green-bg text-notion-green-fg',
  failed: 'bg-notion-red-bg text-notion-red-fg',
};

interface RevealedSecret {
  kind: 'key' | 'webhook';
  title: string;
  value: string;
}

/* ------------------------------------------------------------------ helpers */

function relativeTime(iso?: string): string {
  if (!iso) return 'Never';
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return formatDate(iso);
}

interface DayPoint {
  day: string;
  reads: number;
  writes: number;
  errors: number;
}

/** The API only returns days with traffic, so fill the gaps to draw a continuous range. */
function buildSeries(usage: ApiKeyUsage[], days: number, keyId?: string): DayPoint[] {
  const totals = new Map<string, DayPoint>();
  for (const key of usage) {
    if (keyId && key.keyId !== keyId) continue;
    for (const d of key.days) {
      const point = totals.get(d.day) ?? { day: d.day, reads: 0, writes: 0, errors: 0 };
      point.reads += d.reads;
      point.writes += d.writes;
      point.errors += d.errors;
      totals.set(d.day, point);
    }
  }
  const series: DayPoint[] = [];
  const today = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today - i * 86_400_000).toISOString().slice(0, 10);
    series.push(totals.get(day) ?? { day, reads: 0, writes: 0, errors: 0 });
  }
  return series;
}

function sumSeries(series: DayPoint[]) {
  return series.reduce(
    (acc, d) => ({ reads: acc.reads + d.reads, writes: acc.writes + d.writes, errors: acc.errors + d.errors }),
    { reads: 0, writes: 0, errors: 0 },
  );
}

const shortDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

const pct = (part: number, whole: number) => (whole === 0 ? '0%' : `${((part / whole) * 100).toFixed(part / whole < 0.1 ? 1 : 0)}%`);

function readTabFromHash(): Tab {
  const hash = window.location.hash.replace('#', '') as Tab;
  return TABS.includes(hash) ? hash : 'overview';
}

/* ------------------------------------------------------------------ entry */

export function DeveloperConsole({ health }: { health: HealthState }) {
  const { session, setSession, loading: authLoading, logout } = useAuthSession();

  const signOut = () => {
    void logout();
  };

  // Only a 401 means the session is no longer accepted. Other errors stay on the page.
  const onUnauthorized = useCallback((err: unknown) => {
    if (err instanceof DeveloperApiError && err.status === 401) setSession(null);
  }, [setSession]);

  return (
    <div className="min-h-screen bg-surface-canvas font-sans text-ink">
      <Header health={health} />
      {authLoading ? (
        <div className="flex h-[calc(100vh-4rem)] items-center justify-center text-sm text-ink-muted">Checking session…</div>
      ) : session ? (
        <Console session={session} health={health} onSignOut={signOut} onUnauthorized={onUnauthorized} />
      ) : (
        <AuthGate
          title="Developer Console"
          subtitle="Sign in or create an account to manage your organization's API keys, webhooks, and team."
          onAuthenticated={setSession}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ console shell */

function Console({
  session,
  health,
  onSignOut,
  onUnauthorized,
}: {
  session: AuthSession;
  health: HealthState;
  onSignOut: () => void;
  onUnauthorized: (err: unknown) => void;
}) {
  const token: string | undefined = undefined;
  const isSuperAdmin = Boolean(session.isSuperAdmin);
  const [tab, setTab] = useState<Tab>(() => (isSuperAdmin && !window.location.hash ? 'platform' : readTabFromHash()));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [usage, setUsage] = useState<ApiKeyUsage[]>([]);
  const [endpoints, setEndpoints] = useState<WebhookEndpointRecord[]>([]);
  const [eventTypes, setEventTypes] = useState<PlatformEventType[]>([]);
  const [revealed, setRevealed] = useState<RevealedSecret>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [k, u, e, t] = await Promise.all([listKeys(token), getUsage(token, 30), listEndpoints(token), listEventTypes(token)]);
      setKeys(k);
      setUsage(u);
      setEndpoints(e);
      setEventTypes(t);
      setError(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the console.');
      onUnauthorized(err);
    } finally {
      setLoading(false);
    }
  }, [token, onUnauthorized]);

  useEffect(() => {
    void load();
  }, [load]);

  const go = (next: Tab) => {
    setTab(next);
    setSidebarOpen(false);
    window.history.replaceState(null, '', `/developer#${next}`);
    window.scrollTo({ top: 0 });
  };

  const activeKeys = keys.filter((k) => !k.revokedAt);
  const nav: Array<{ id: Tab; label: string; count?: number; icon: ReactNode }> = [
    ...(isSuperAdmin ? [{ id: 'platform' as Tab, label: 'Platform admin', icon: <SearchIcon className="h-4 w-4" /> }] : []),
    { id: 'overview', label: 'Overview', icon: <SearchIcon className="h-4 w-4" /> },
    { id: 'keys', label: 'API keys', count: activeKeys.length, icon: <BracesIcon className="h-4 w-4" /> },
    { id: 'webhooks', label: 'Webhooks', count: endpoints.length, icon: <LinkIcon className="h-4 w-4" /> },
    { id: 'usage', label: 'Usage', icon: <ArrowRightIcon className="h-4 w-4" /> },
    ...(!isSuperAdmin ? [{ id: 'team' as Tab, label: 'Team & org', icon: <BracesIcon className="h-4 w-4" /> }] : []),
  ];

  const ctx: ViewContext = { token, keys, usage, endpoints, eventTypes, loading, reload: load, reveal: setRevealed, fail: setError, go };

  const sidebarBody = (
    <div className="flex h-full flex-col">
      <div className="border-b border-surface-line p-4">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Environment</p>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-ink-strong">{IS_LOCAL ? 'Local development' : 'Production'}</span>
          <ApiStatus health={health} />
        </div>
        <code className="mt-1 block truncate font-mono text-[11px] text-ink-muted" title={API_URL}>
          {API_URL}
        </code>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Console</p>
        <nav className="space-y-0.5">
          {nav.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${
                  active
                    ? 'bg-white font-semibold text-ink-strong shadow-card ring-1 ring-surface-line'
                    : 'text-ink-muted hover:bg-white/70 hover:text-ink-strong'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className={active ? 'text-brand' : 'text-ink-faint'}>{item.icon}</span>
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${
                      active ? 'bg-brand-soft text-brand' : 'bg-surface-line/70 text-ink-muted'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-6 border-t border-surface-line pt-4">
          <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Resources</p>
          <a href="/docs" className="block rounded-lg px-2.5 py-1.5 text-sm text-ink-muted transition hover:bg-white/70 hover:text-ink-strong">
            Developer docs
          </a>
          <a href="/developers" className="block rounded-lg px-2.5 py-1.5 text-sm text-ink-muted transition hover:bg-white/70 hover:text-ink-strong">
            Use cases
          </a>
          <a href="/workspace" className="block rounded-lg px-2.5 py-1.5 text-sm text-ink-muted transition hover:bg-white/70 hover:text-ink-strong">
            Workspace
          </a>
        </div>
      </div>

      <div className="border-t border-surface-line bg-white/70 p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink-strong">
              {isSuperAdmin ? 'Platform Super Admin' : session.org.name}
            </p>
            <p className="truncate text-[11px] text-ink-faint">
              {isSuperAdmin ? 'All organizations' : `${session.user.name} · ${session.role === 'org_admin' ? 'Admin' : 'Member'}`}
            </p>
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
    </div>
  );

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col md:flex-row">
      {/* Mobile console bar */}
      <div className="flex items-center justify-between border-b border-surface-line bg-surface-sidebar px-4 py-2.5 md:hidden">
        <button
          type="button"
          onClick={() => setSidebarOpen((open) => !open)}
          className="inline-flex items-center gap-2 rounded-md border border-surface-line bg-white px-2.5 py-1 text-xs font-medium text-ink-strong"
        >
          {sidebarOpen ? 'Close menu' : 'Console menu'}
          <span className="text-ink-faint">· {nav.find((n) => n.id === tab)?.label}</span>
        </button>
        <button type="button" onClick={onSignOut} className="text-xs font-medium text-ink-muted hover:text-notion-red-fg">
          Sign out
        </button>
      </div>
      {sidebarOpen && <div className="border-b border-surface-line bg-surface-sidebar md:hidden">{sidebarBody}</div>}

      {/* Desktop full-height left sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-surface-line bg-surface-sidebar/80 md:sticky md:top-16 md:block md:h-[calc(100vh-4rem)]">
        {sidebarBody}
      </aside>

      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto max-w-5xl space-y-6">
          {error && (
            <div className="flex items-start justify-between gap-4 rounded-xl border border-notion-red-fg/25 bg-notion-red-bg px-4 py-3 text-sm text-notion-red-fg">
              <span>{error}</span>
              <button type="button" className="text-xs font-medium underline" onClick={() => setError(undefined)}>
                Dismiss
              </button>
            </div>
          )}

          {tab === 'platform' && isSuperAdmin && <PlatformAdminView fail={setError} />}
          {tab === 'overview' && <OverviewView {...ctx} />}
          {tab === 'keys' && <KeysView {...ctx} />}
          {tab === 'webhooks' && <WebhooksView {...ctx} />}
          {tab === 'usage' && <UsageView {...ctx} />}
          {tab === 'team' && !isSuperAdmin && <TeamView session={session} fail={setError} />}
        </div>
      </main>

      {revealed && <SecretModal secret={revealed} onClose={() => setRevealed(undefined)} />}
    </div>
  );
}

interface ViewContext {
  token?: string;
  keys: ApiKeyRecord[];
  usage: ApiKeyUsage[];
  endpoints: WebhookEndpointRecord[];
  eventTypes: PlatformEventType[];
  loading: boolean;
  reload: () => Promise<void>;
  reveal: (secret: RevealedSecret) => void;
  fail: (message: string) => void;
  go: (tab: Tab) => void;
}

/* ------------------------------------------------------------------ shared UI */

function PageHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-strong">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}

function Panel({ title, description, action, children, padded = true }: { title?: string; description?: string; action?: ReactNode; children: ReactNode; padded?: boolean }) {
  return (
    <section className="overflow-hidden rounded-xl border border-surface-line bg-white shadow-card">
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-line px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold text-ink-strong">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

function StatCard({ label, value, hint, tone = 'text-ink-strong', children }: { label: string; value: string; hint?: string; tone?: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-surface-line bg-white p-4 shadow-card">
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold tracking-tight ${tone}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-ink-faint">{hint}</p>}
      {children}
    </div>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <p className="text-sm font-semibold text-ink-strong">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-ink-muted">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function ScopeChips({ scopes }: { scopes: ApiKeyScope[] }) {
  const tone: Record<ApiKeyScope, string> = {
    read: 'bg-notion-blue-bg text-notion-blue-fg',
    write: 'bg-notion-orange-bg text-notion-orange-fg',
    admin: 'bg-notion-purple-bg text-notion-purple-fg',
  };
  return (
    <span className="flex flex-wrap gap-1">
      {scopes.map((s) => (
        <span key={s} className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${tone[s]}`}>
          {s}
        </span>
      ))}
    </span>
  );
}

function RequestChart({ series, height = 140 }: { series: DayPoint[]; height?: number }) {
  const max = Math.max(1, ...series.map((d) => d.reads + d.writes));
  const first = series[0];
  const middle = series[Math.floor(series.length / 2)];
  const last = series[series.length - 1];
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {series.map((d) => {
          const total = d.reads + d.writes;
          return (
            <div
              key={d.day}
              className="group relative flex h-full flex-1 flex-col justify-end"
              title={`${shortDay(d.day)} · ${total} requests (${d.reads} reads, ${d.writes} writes, ${d.errors} errors)`}
            >
              {total === 0 ? (
                <div className="h-[2px] rounded-full bg-surface-line" />
              ) : (
                <div className="flex flex-col overflow-hidden rounded-t-[3px]" style={{ height: `${Math.max(4, (total / max) * 100)}%` }}>
                  {d.errors > 0 && <div className="bg-notion-red-fg" style={{ height: `${(d.errors / total) * 100}%`, minHeight: 2 }} />}
                  <div className="bg-brand" style={{ flexGrow: d.writes }} />
                  <div className="bg-[#9ccbf3]" style={{ flexGrow: d.reads }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-ink-faint">
        <span>{first ? shortDay(first.day) : ''}</span>
        <span>{middle ? shortDay(middle.day) : ''}</span>
        <span>{last ? 'Today' : ''}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-ink-muted">
        <Legend color="bg-[#9ccbf3]" label="Reads" />
        <Legend color="bg-brand" label="Writes" />
        <Legend color="bg-notion-red-fg" label="Errors" />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-sm ${color}`} />
      {label}
    </span>
  );
}

function Sparkline({ series }: { series: DayPoint[] }) {
  const max = Math.max(1, ...series.map((d) => d.reads + d.writes));
  return (
    <span className="inline-flex h-5 items-end gap-px">
      {series.map((d) => (
        <span
          key={d.day}
          className={`w-[3px] rounded-sm ${d.reads + d.writes > 0 ? 'bg-brand/70' : 'bg-surface-line'}`}
          style={{ height: `${Math.max(10, ((d.reads + d.writes) / max) * 100)}%` }}
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ overview */

function OverviewView({ keys, usage, endpoints, loading, go }: ViewContext) {
  const series = useMemo(() => buildSeries(usage, 30), [usage]);
  const totals = sumSeries(series);
  const requests = totals.reads + totals.writes;
  const activeKeys = keys.filter((k) => !k.revokedAt);
  const activeEndpoints = endpoints.filter((e) => e.active);

  const steps = [
    { done: activeKeys.length > 0, title: 'Create an API key', body: 'Issue a scoped key for your service or assistant.', action: () => go('keys'), cta: 'Create key' },
    { done: requests > 0, title: 'Make your first request', body: 'Call GET /me with the key to confirm it works.', href: '/docs#quickstart', cta: 'See example' },
    { done: endpoints.length > 0, title: 'Register a webhook', body: 'Get signed events when documents, audits, or agents finish.', action: () => go('webhooks'), cta: 'Add endpoint' },
    { done: false, optional: true, title: 'Connect an AI assistant', body: 'Add the MCP server to Cursor or Claude Desktop.', href: '/docs#mcp', cta: 'MCP guide' },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const topKeys = usage
    .filter((u) => u.totalRequests > 0)
    .sort((a, b) => b.totalRequests - a.totalRequests)
    .slice(0, 5);
  const nameById = new Map(keys.map((k) => [k.id, k]));

  return (
    <>
      <PageHeader title="Overview" description="Health of your integrations over the last 30 days." />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active API keys" value={loading ? '—' : String(activeKeys.length)} hint={`${keys.length - activeKeys.length} revoked or rotated`} />
        <StatCard label="Requests · 30 days" value={loading ? '—' : requests.toLocaleString()} hint={`${totals.reads.toLocaleString()} reads · ${totals.writes.toLocaleString()} writes`} />
        <StatCard
          label="Error rate"
          value={loading ? '—' : pct(totals.errors, requests)}
          hint={`${totals.errors.toLocaleString()} failed requests`}
          tone={totals.errors > 0 && totals.errors / Math.max(1, requests) > 0.05 ? 'text-notion-red-fg' : 'text-ink-strong'}
        />
        <StatCard label="Webhook endpoints" value={loading ? '—' : String(activeEndpoints.length)} hint={endpoints.length ? 'Receiving signed events' : 'None registered'} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="API requests" description="All keys, per day" action={<button type="button" className={btnSecondary} onClick={() => go('usage')}>View usage</button>}>
          {requests === 0 && !loading ? (
            <EmptyState title="No requests yet" body="Requests made with an API key show up here within seconds." />
          ) : (
            <RequestChart series={series} />
          )}
        </Panel>

        <Panel title="Get started" description={`${doneCount} of ${steps.length - 1} required steps complete`}>
          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-surface-sidebar">
            <div className="h-full rounded-full bg-notion-green-fg transition-all" style={{ width: `${(doneCount / (steps.length - 1)) * 100}%` }} />
          </div>
          <ol className="space-y-3">
            {steps.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    step.done ? 'bg-notion-green-fg text-white' : 'border border-surface-line text-ink-faint'
                  }`}
                >
                  {step.done ? '✓' : index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${step.done ? 'text-ink-muted line-through' : 'text-ink-strong'}`}>
                    {step.title}
                    {step.optional && <span className="ml-1.5 text-[10px] font-normal text-ink-faint no-underline">optional</span>}
                  </p>
                  <p className="text-xs text-ink-muted">{step.body}</p>
                </div>
                {!step.done &&
                  (step.href ? (
                    <a href={step.href} className="shrink-0 text-xs font-medium text-brand hover:underline">
                      {step.cta}
                    </a>
                  ) : (
                    <button type="button" onClick={step.action} className="shrink-0 text-xs font-medium text-brand hover:underline">
                      {step.cta}
                    </button>
                  ))}
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <Panel title="Most active keys" description="Ranked by requests in the last 30 days" padded={false}>
        {topKeys.length === 0 ? (
          <EmptyState
            title="No key activity yet"
            body="Create a key and call the API to see which integrations are busiest."
            action={
              <button type="button" className={btnPrimary} onClick={() => go('keys')}>
                Create an API key
              </button>
            }
          />
        ) : (
          <table className="w-full text-left text-sm">
            <tbody className="divide-y divide-surface-line">
              {topKeys.map((u) => {
                const key = nameById.get(u.keyId);
                return (
                  <tr key={u.keyId}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-ink-strong">{key?.name ?? u.name}</p>
                      <p className="font-mono text-[11px] text-ink-faint">{key?.prefix}…</p>
                    </td>
                    <td className="px-5 py-3">{key && <ScopeChips scopes={key.scopes} />}</td>
                    <td className="px-5 py-3">
                      <Sparkline series={buildSeries(usage, 30, u.keyId)} />
                    </td>
                    <td className="px-5 py-3 text-right font-medium tabular-nums text-ink-strong">{u.totalRequests.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ keys */

function KeysView({ token, keys, usage, loading, reload, reveal, fail }: ViewContext) {
  const [creating, setCreating] = useState(false);
  const [showRevoked, setShowRevoked] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiKeyScope[]>(['read', 'write']);
  const [busy, setBusy] = useState(false);

  const usageById = new Map(usage.map((u) => [u.keyId, u]));
  const visible = keys.filter((k) => showRevoked || !k.revokedAt);
  const revokedCount = keys.filter((k) => k.revokedAt).length;

  const toggle = (scope: ApiKeyScope) => setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || scopes.length === 0) return;
    setBusy(true);
    try {
      const created = await createKey(token, name.trim(), scopes);
      reveal({ kind: 'key', title: `API key created: ${created.record.name}`, value: created.key });
      setName('');
      setScopes(['read', 'write']);
      setCreating(false);
      await reload();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not create the key.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRotate(key: ApiKeyRecord) {
    if (!window.confirm(`Rotate "${key.name}"? The current key stops working immediately.`)) return;
    try {
      const rotated = await rotateKey(token, key.id);
      reveal({ kind: 'key', title: `Key rotated: ${rotated.record.name}`, value: rotated.key });
      await reload();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not rotate the key.');
    }
  }

  async function handleRevoke(key: ApiKeyRecord) {
    if (!window.confirm(`Revoke "${key.name}"? Requests with it will start failing.`)) return;
    try {
      await revokeKey(token, key.id);
      await reload();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not revoke the key.');
    }
  }

  return (
    <>
      <PageHeader
        title="API keys"
        description="Give each service or assistant its own key with only the scopes it needs. Keys are shown once and stored as a hash."
        action={
          !creating && (
            <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>
              + Create key
            </button>
          )
        }
      />

      {creating && (
        <Panel title="New API key" action={<button type="button" className="text-xs text-ink-muted hover:text-ink-strong" onClick={() => setCreating(false)}>Cancel</button>}>
          <form onSubmit={handleCreate} className="space-y-5">
            <div>
              <p className="text-xs font-medium text-ink-muted">Start from a preset</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {KEY_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setName(p.name);
                      setScopes(p.scopes);
                    }}
                    className="rounded-full border border-surface-line bg-white px-3 py-1 text-xs text-ink transition hover:border-brand hover:text-brand"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block max-w-md">
              <span className="text-xs font-medium text-ink-muted">Name</span>
              <input className={`${inputClass} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Invoice pipeline (production)" maxLength={80} autoFocus />
            </label>
            <fieldset>
              <legend className="text-xs font-medium text-ink-muted">Scopes</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {SCOPES.map((s) => {
                  const on = scopes.includes(s.scope);
                  return (
                    <label
                      key={s.scope}
                      className={`cursor-pointer rounded-xl border p-3 transition ${on ? 'border-brand bg-brand-soft/60 ring-1 ring-brand' : 'border-surface-line bg-white hover:border-ink-ghost'}`}
                    >
                      <span className="flex items-center gap-2">
                        <input type="checkbox" className="accent-[#2383e2]" checked={on} onChange={() => toggle(s.scope)} />
                        <span className="text-sm font-semibold text-ink-strong">{s.title}</span>
                        <code className="ml-auto font-mono text-[10px] text-ink-faint">{s.scope}</code>
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-ink-muted">{s.body}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="flex items-center justify-end gap-2 border-t border-surface-line pt-4">
              <button type="button" className={btnSecondary} onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" className={btnPrimary} disabled={busy || !name.trim() || scopes.length === 0}>
                {busy ? 'Creating…' : 'Create key'}
              </button>
            </div>
          </form>
        </Panel>
      )}

      <Panel
        padded={false}
        title={`${visible.length} ${showRevoked ? 'keys' : 'active keys'}`}
        action={
          revokedCount > 0 && (
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <input type="checkbox" className="accent-[#2383e2]" checked={showRevoked} onChange={(e) => setShowRevoked(e.target.checked)} />
              Show revoked ({revokedCount})
            </label>
          )
        }
      >
        {!loading && visible.length === 0 ? (
          <EmptyState
            title="No API keys yet"
            body="Create a key to call the REST API, use the SDK, or connect the MCP server."
            action={
              <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>
                + Create your first key
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-surface-soft text-[11px] uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Name</th>
                  <th className="px-3 py-2.5 font-semibold">Scopes</th>
                  <th className="px-3 py-2.5 font-semibold">Last used</th>
                  <th className="px-3 py-2.5 font-semibold">30 days</th>
                  <th className="px-3 py-2.5 font-semibold">Created</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-line">
                {visible.map((key) => {
                  const u = usageById.get(key.id);
                  const revoked = Boolean(key.revokedAt);
                  return (
                    <tr key={key.id} className={revoked ? 'opacity-55' : ''}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${revoked ? 'bg-ink-ghost' : 'bg-notion-green-fg'}`} />
                          <span className="font-medium text-ink-strong">{key.name}</span>
                          {revoked && (
                            <span className="rounded bg-notion-gray-bg px-1.5 py-0.5 text-[10px] font-medium text-notion-gray-fg">
                              {key.rotatedFromId ? 'rotated' : 'revoked'}
                            </span>
                          )}
                        </div>
                        <code className="ml-4 font-mono text-[11px] text-ink-faint">{key.prefix}••••••••</code>
                      </td>
                      <td className="px-3 py-3">
                        <ScopeChips scopes={key.scopes} />
                      </td>
                      <td className="px-3 py-3 text-xs text-ink-muted" title={key.lastUsedAt ? formatDate(key.lastUsedAt) : undefined}>
                        {relativeTime(key.lastUsedAt)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <Sparkline series={buildSeries(usage, 30, key.id)} />
                          <span className="text-xs tabular-nums text-ink-muted">{(u?.totalRequests ?? 0).toLocaleString()}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-ink-muted">{formatDate(key.createdAt)}</td>
                      <td className="px-5 py-3">
                        {!revoked && (
                          <div className="flex justify-end gap-2">
                            <button type="button" className={btnSecondary} onClick={() => void handleRotate(key)}>
                              Rotate
                            </button>
                            <button type="button" className={btnDanger} onClick={() => void handleRevoke(key)}>
                              Revoke
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Use a key" description="Send it as a Bearer token. The SDK and MCP server read it from DI_API_KEY.">
        <CodeBlock
          label="terminal"
          code={`export DI_API_KEY=dik_live_your_key

curl -H "Authorization: Bearer $DI_API_KEY" ${API_URL}/me`}
        />
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ webhooks */

function WebhooksView({ token, endpoints, eventTypes, reload, reveal, fail }: ViewContext) {
  const [creating, setCreating] = useState(false);
  const [url, setUrl] = useState('');
  const [allEvents, setAllEvents] = useState(true);
  const [events, setEvents] = useState<PlatformEventType[]>([]);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(endpoints[0]?.id);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryRecord[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string }>();

  useEffect(() => {
    if (!selectedId && endpoints[0]) setSelectedId(endpoints[0].id);
  }, [endpoints, selectedId]);

  const selected = endpoints.find((e) => e.id === selectedId);

  const loadDeliveries = useCallback(
    async (id: string) => {
      setLoadingDeliveries(true);
      try {
        setDeliveries(await listDeliveries(token, id));
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Could not load deliveries.');
      } finally {
        setLoadingDeliveries(false);
      }
    },
    [token, fail],
  );

  useEffect(() => {
    setTestResult(undefined);
    if (selectedId) void loadDeliveries(selectedId);
    else setDeliveries([]);
  }, [selectedId, loadDeliveries]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const target = url.trim();
    if (!target) return;
    setBusy(true);
    try {
      const created = await createEndpoint(token, target, allEvents ? ['*'] : events);
      reveal({ kind: 'webhook', title: `Signing secret for ${created.endpoint.url}`, value: created.secret });
      setUrl('');
      setEvents([]);
      setAllEvents(true);
      setCreating(false);
      setSelectedId(created.endpoint.id);
      await reload();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not register the endpoint.';
      fail(
        /private or loopback/i.test(message)
          ? `${message} Use a webhook.site test URL, or expose your local server with a tunnel (for example ngrok) and paste its https URL.`
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleTest(endpoint: WebhookEndpointRecord) {
    setTesting(true);
    setTestResult(undefined);
    try {
      const delivery = await testEndpoint(token, endpoint.id);
      setTestResult(
        delivery.status === 'succeeded'
          ? { ok: true, text: `Delivered. Your endpoint responded with HTTP ${delivery.responseStatus}.` }
          : { ok: false, text: `Not delivered yet: ${delivery.error ?? 'will retry with backoff'}.` },
      );
      await loadDeliveries(endpoint.id);
    } catch (err) {
      setTestResult({ ok: false, text: err instanceof Error ? err.message : 'Test failed.' });
    } finally {
      setTesting(false);
    }
  }

  async function handleDelete(endpoint: WebhookEndpointRecord) {
    if (!window.confirm(`Delete the webhook for ${endpoint.url}? Pending retries are dropped.`)) return;
    try {
      await deleteEndpoint(token, endpoint.id);
      setSelectedId(undefined);
      await reload();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not delete the endpoint.');
    }
  }

  const succeeded = deliveries.filter((d) => d.status === 'succeeded').length;
  const failed = deliveries.filter((d) => d.status === 'failed').length;

  return (
    <>
      <PageHeader
        title="Webhooks"
        description="We send a signed POST to your URL when something happens. Failed deliveries retry up to 5 times with backoff."
        action={
          !creating && (
            <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>
              + Add endpoint
            </button>
          )
        }
      />

      {(creating || endpoints.length === 0) && <WebhookFlow />}

      {creating && (
        <Panel title="New endpoint" action={<button type="button" className="text-xs text-ink-muted hover:text-ink-strong" onClick={() => setCreating(false)}>Cancel</button>}>
          <form onSubmit={handleCreate} className="space-y-5">
            <UrlChooser onUse={setUrl} />
            <label className="block">
              <span className="text-xs font-medium text-ink-muted">Endpoint URL: where should we send events?</span>
              <input
                className={`${inputClass} mt-1 font-mono`}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://webhook.site/your-unique-id  or  https://api.yourapp.com/webhooks/di"
                autoFocus
              />
              <span className="mt-1 block text-[11px] text-ink-faint">
                This is <strong className="text-ink-muted">your</strong> server, not this API. It must accept POST requests.
              </span>
            </label>
            <fieldset>
              <legend className="text-xs font-medium text-ink-muted">Events to send</legend>
              <div className="mt-2 flex gap-2">
                {[
                  { on: true, label: 'All events' },
                  { on: false, label: 'Choose events' },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setAllEvents(opt.on)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${allEvents === opt.on ? 'border-brand bg-brand-soft text-brand' : 'border-surface-line bg-white text-ink-muted'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {!allEvents && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {eventTypes.map((type) => {
                    const on = events.includes(type);
                    return (
                      <label
                        key={type}
                        className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition ${on ? 'border-brand bg-brand-soft/60' : 'border-surface-line bg-white hover:border-ink-ghost'}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-[#2383e2]"
                          checked={on}
                          onChange={() => setEvents((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]))}
                        />
                        <span>
                          <code className="block font-mono text-[12px] font-medium text-ink-strong">{type}</code>
                          <span className="text-[11px] text-ink-muted">{EVENT_HINT[type]}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <div className="flex items-center justify-end gap-2 border-t border-surface-line pt-4">
              <button type="button" className={btnSecondary} onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" className={btnPrimary} disabled={busy || !url.trim() || (!allEvents && events.length === 0)}>
                {busy ? 'Adding…' : 'Add endpoint'}
              </button>
            </div>
          </form>
        </Panel>
      )}

      {endpoints.length === 0 ? (
        <Panel>
          <EmptyState
            title="No endpoints yet"
            body="Add one to start receiving events. Not sure what URL to use? The form shows you three options, including a free test inbox."
            action={
              !creating && (
                <button type="button" className={btnPrimary} onClick={() => setCreating(true)}>
                  + Add your first endpoint
                </button>
              )
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className="space-y-2">
            {endpoints.map((endpoint) => {
              const active = endpoint.id === selectedId;
              return (
                <button
                  key={endpoint.id}
                  type="button"
                  onClick={() => setSelectedId(endpoint.id)}
                  className={`block w-full rounded-xl border p-3.5 text-left transition ${active ? 'border-brand bg-white shadow-card ring-1 ring-brand' : 'border-surface-line bg-white hover:border-ink-ghost'}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${endpoint.active ? 'bg-notion-green-fg' : 'bg-ink-ghost'}`} />
                    <span className="truncate font-mono text-xs font-medium text-ink-strong">{endpoint.url.replace(/^https?:\/\//, '')}</span>
                  </div>
                  <p className="mt-1.5 pl-4 text-[11px] text-ink-muted">
                    {endpoint.events.includes('*') ? 'All events' : `${endpoint.events.length} events`} · added {formatDate(endpoint.createdAt)}
                  </p>
                </button>
              );
            })}
          </div>

          {selected && (
            <div className="min-w-0 space-y-6">
              <Panel
                title="Endpoint"
                action={
                  <div className="flex gap-2">
                    <button type="button" className={btnSecondary} disabled={testing} onClick={() => void handleTest(selected)}>
                      {testing ? 'Sending…' : 'Send test event'}
                    </button>
                    <button type="button" className={btnDanger} onClick={() => void handleDelete(selected)}>
                      Delete
                    </button>
                  </div>
                }
              >
                <code className="block break-all font-mono text-sm text-ink-strong">{selected.url}</code>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(selected.events.includes('*') ? ['All events'] : selected.events).map((e) => (
                    <span key={e} className="rounded bg-notion-green-bg px-1.5 py-0.5 font-mono text-[11px] text-notion-green-fg">
                      {e}
                    </span>
                  ))}
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-surface-line pt-4 text-center">
                  <div>
                    <dt className="text-[11px] text-ink-faint">Recent deliveries</dt>
                    <dd className="text-lg font-bold text-ink-strong">{deliveries.length}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-ink-faint">Success rate</dt>
                    <dd className="text-lg font-bold text-notion-green-fg">{deliveries.length ? pct(succeeded, deliveries.length) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-ink-faint">Failed</dt>
                    <dd className={`text-lg font-bold ${failed ? 'text-notion-red-fg' : 'text-ink-strong'}`}>{failed}</dd>
                  </div>
                </dl>
                {testResult && (
                  <p className={`mt-4 rounded-lg px-3 py-2 text-xs ${testResult.ok ? 'bg-notion-green-bg text-notion-green-fg' : 'bg-notion-yellow-bg text-[#89632a]'}`}>{testResult.text}</p>
                )}
              </Panel>

              <Panel title="Recent deliveries" description="Last 20 attempts for this endpoint" padded={false} action={<button type="button" className={btnSecondary} onClick={() => void loadDeliveries(selected.id)}>Refresh</button>}>
                {loadingDeliveries ? (
                  <div className="flex justify-center py-10">
                    <SpinnerIcon className="h-5 w-5 text-ink-faint" />
                  </div>
                ) : deliveries.length === 0 ? (
                  <EmptyState title="No deliveries yet" body="Send a test event, or process a document to trigger a real one." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-left text-xs">
                      <thead className="bg-surface-soft text-[11px] uppercase tracking-wide text-ink-faint">
                        <tr>
                          <th className="px-5 py-2.5 font-semibold">Event</th>
                          <th className="px-3 py-2.5 font-semibold">Status</th>
                          <th className="px-3 py-2.5 font-semibold">Attempts</th>
                          <th className="px-3 py-2.5 font-semibold">Response</th>
                          <th className="px-5 py-2.5 font-semibold">When</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-line">
                        {deliveries.map((d) => (
                          <tr key={d.id}>
                            <td className="px-5 py-2.5">
                              <code className="font-mono font-medium text-ink-strong">{d.eventType}</code>
                              {d.error && (
                                <p className="mt-0.5 max-w-[280px] truncate text-[11px] text-notion-red-fg" title={d.error}>
                                  {d.error}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${DELIVERY_TONE[d.status]}`}>{d.status}</span>
                            </td>
                            <td className="px-3 py-2.5 tabular-nums text-ink-muted">
                              {d.attempts}/{d.maxAttempts}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-ink-muted">{d.responseStatus ? `HTTP ${d.responseStatus}` : '—'}</td>
                            <td className="px-5 py-2.5 text-ink-muted" title={formatDate(d.createdAt)}>
                              {relativeTime(d.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function WebhookFlow() {
  const steps = [
    {
      n: '1',
      title: 'Something happens here',
      body: 'A document finishes, an audit completes, or an agent waits for approval.',
      tone: 'bg-notion-blue-fg',
      visual: (
        <div className="flex flex-wrap gap-1">
          {['document.processed', 'audit.completed', 'agent.run.*'].map((e) => (
            <span key={e} className="rounded bg-notion-blue-bg px-1.5 py-0.5 font-mono text-[10px] text-notion-blue-fg">
              {e}
            </span>
          ))}
        </div>
      ),
    },
    {
      n: '2',
      title: 'We POST it to your URL',
      body: 'A signed JSON request goes to the Endpoint URL you add below.',
      tone: 'bg-notion-purple-fg',
      visual: (
        <div className="rounded-md border border-dashed border-notion-purple-fg/40 bg-white px-2 py-1 font-mono text-[10px] text-ink-strong">
          POST https://<span className="text-notion-purple-fg">your-app.com</span>/webhooks/di
        </div>
      ),
    },
    {
      n: '3',
      title: 'Your app reacts',
      body: 'Check the DI-Signature, then update a record, send a message, or start a job.',
      tone: 'bg-notion-green-fg',
      visual: (
        <div className="flex flex-wrap gap-1">
          {['Update ERP', 'Notify Slack', 'Start review'].map((e) => (
            <span key={e} className="rounded bg-notion-green-bg px-1.5 py-0.5 text-[10px] font-medium text-notion-green-fg">
              {e}
            </span>
          ))}
        </div>
      ),
    },
  ];

  return (
    <section className="rounded-2xl border border-surface-line bg-gradient-to-br from-white via-white to-notion-purple-bg/40 p-5 shadow-card">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">How webhooks work</p>
      <ol className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch">
        {steps.map((step, index) => (
          <li key={step.n} className="contents">
            <div className="flex flex-col rounded-xl border border-surface-line bg-white p-4">
              <div className="flex items-center gap-2">
                <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white ${step.tone}`}>{step.n}</span>
                <p className="text-sm font-semibold text-ink-strong">{step.title}</p>
              </div>
              <p className="mt-2 text-xs leading-5 text-ink-muted">{step.body}</p>
              <div className="mt-auto pt-3">{step.visual}</div>
            </div>
            {index < steps.length - 1 && (
              <span aria-hidden="true" className="hidden items-center justify-center text-ink-ghost md:flex">
                <ArrowRightIcon className="h-5 w-5" />
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

type UrlOption = 'test' | 'local' | 'production';

function UrlChooser({ onUse }: { onUse: (url: string) => void }) {
  const [choice, setChoice] = useState<UrlOption>('test');

  const options: Array<{ id: UrlOption; badge: string; title: string; body: string; tone: string }> = [
    { id: 'test', badge: 'Easiest', title: 'Just trying it out', body: 'Use a free test inbox. No code needed.', tone: 'bg-notion-green-bg text-notion-green-fg' },
    { id: 'local', badge: 'Developers', title: 'Building on my machine', body: 'Send events to your local server through a tunnel.', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
    { id: 'production', badge: 'Live', title: 'My real backend', body: 'Your public HTTPS API route.', tone: 'bg-notion-purple-bg text-notion-purple-fg' },
  ];

  return (
    <div>
      <p className="text-xs font-medium text-ink-muted">Which URL should I enter?</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {options.map((o) => {
          const on = choice === o.id;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => setChoice(o.id)}
              className={`rounded-xl border p-3 text-left transition ${on ? 'border-brand bg-brand-soft/50 ring-1 ring-brand' : 'border-surface-line bg-white hover:border-ink-ghost'}`}
            >
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${o.tone}`}>{o.badge}</span>
              <span className="mt-2 block text-sm font-semibold text-ink-strong">{o.title}</span>
              <span className="mt-0.5 block text-xs text-ink-muted">{o.body}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-xl border border-surface-line bg-surface-soft p-4 text-xs leading-5 text-ink">
        {choice === 'test' && (
          <ol className="space-y-2">
            <Step n={1}>
              Open{' '}
              <a href="https://webhook.site" target="_blank" rel="noreferrer" className="font-medium text-brand underline underline-offset-2">
                webhook.site ↗
              </a>{' '}
              in a new tab. It gives you a unique URL right away.
            </Step>
            <Step n={2}>
              Copy it. It looks like <code className="rounded bg-white px-1 font-mono text-[11px]">https://webhook.site/1b2c3d4e-…</code>
            </Step>
            <Step n={3}>Paste it below, click <strong>Add endpoint</strong>, then <strong>Send test event</strong>. The event appears in that tab.</Step>
          </ol>
        )}
        {choice === 'local' && (
          <ol className="space-y-2">
            <Step n={1}>
              Run a small server that accepts POST requests, for example on port 4000 (see the{' '}
              <a href="/docs#webhooks" className="font-medium text-brand underline underline-offset-2">
                receiver example
              </a>
              ).
            </Step>
            <Step n={2}>
              Localhost addresses are always blocked for security. Expose the server with a tunnel such as{' '}
              <code className="rounded bg-white px-1 font-mono text-[11px]">ngrok http 4000</code>.
            </Step>
            <Step n={3}>
              Paste the tunnel's https URL, for example{' '}
              <button type="button" onClick={() => onUse('https://your-id.ngrok-free.app/webhooks/di')} className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-brand ring-1 ring-surface-line hover:ring-brand">
                https://your-id.ngrok-free.app/webhooks/di ↵
              </button>
            </Step>
          </ol>
        )}
        {choice === 'production' && (
          <ol className="space-y-2">
            <Step n={1}>Add a POST route to your backend that is reachable over HTTPS.</Step>
            <Step n={2}>
              Verify the <code className="rounded bg-white px-1 font-mono text-[11px]">DI-Signature</code> header with the signing secret shown after you add the endpoint.
            </Step>
            <Step n={3}>
              Enter its full URL, for example{' '}
              <button
                type="button"
                onClick={() => onUse('https://api.yourapp.com/webhooks/document-intelligence')}
                className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-brand ring-1 ring-surface-line hover:ring-brand"
              >
                https://api.yourapp.com/webhooks/document-intelligence ↵
              </button>
            </Step>
          </ol>
        )}
      </div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ink-strong text-[9px] font-bold text-white">{n}</span>
      <span>{children}</span>
    </li>
  );
}

/* ------------------------------------------------------------------ usage */

function UsageView({ token, keys, usage: initialUsage, fail }: ViewContext) {
  const [days, setDays] = useState(30);
  const [usage, setUsage] = useState(initialUsage);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (days === 30) {
      setUsage(initialUsage);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getUsage(token, days)
      .then((u) => !cancelled && setUsage(u))
      .catch((err: unknown) => fail(err instanceof Error ? err.message : 'Could not load usage.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [days, token, initialUsage, fail]);

  const series = useMemo(() => buildSeries(usage, days), [usage, days]);
  const totals = sumSeries(series);
  const requests = totals.reads + totals.writes;
  const keyById = new Map(keys.map((k) => [k.id, k]));
  const rows = [...usage].sort((a, b) => b.totalRequests - a.totalRequests);
  const max = Math.max(1, ...rows.map((r) => r.totalRequests));

  return (
    <>
      <PageHeader
        title="Usage"
        description="Every authenticated request is counted per key. Reads are GET requests; writes are everything else."
        action={
          <div className="inline-flex rounded-lg border border-surface-line bg-white p-0.5">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${days === d ? 'bg-ink-strong text-white' : 'text-ink-muted hover:text-ink-strong'}`}
              >
                {d} days
              </button>
            ))}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total requests" value={requests.toLocaleString()} hint={`Last ${days} days`} />
        <StatCard label="Reads" value={totals.reads.toLocaleString()} hint={pct(totals.reads, requests)} />
        <StatCard label="Writes" value={totals.writes.toLocaleString()} hint={pct(totals.writes, requests)} />
        <StatCard label="Errors" value={totals.errors.toLocaleString()} hint={`${pct(totals.errors, requests)} error rate`} tone={totals.errors ? 'text-notion-red-fg' : 'text-ink-strong'} />
      </div>

      <Panel title="Requests per day" description="All keys combined">
        {loading ? (
          <div className="flex h-[180px] items-center justify-center">
            <SpinnerIcon className="h-5 w-5 text-ink-faint" />
          </div>
        ) : (
          <RequestChart series={series} height={180} />
        )}
      </Panel>

      <Panel title="By key" padded={false}>
        {rows.length === 0 ? (
          <EmptyState title="No keys yet" body="Usage appears here once a key makes its first request." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-surface-soft text-[11px] uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Key</th>
                  <th className="px-3 py-2.5 font-semibold">Share</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Requests</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Reads</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Writes</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Error rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-line">
                {rows.map((u) => {
                  const t = sumSeries(buildSeries(usage, days, u.keyId));
                  const key = keyById.get(u.keyId);
                  return (
                    <tr key={u.keyId} className={key?.revokedAt ? 'opacity-55' : ''}>
                      <td className="px-5 py-3">
                        <p className="font-medium text-ink-strong">{key?.name ?? u.name}</p>
                        <p className="font-mono text-[11px] text-ink-faint">{key?.prefix}…</p>
                      </td>
                      <td className="w-[28%] px-3 py-3">
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-sidebar">
                          <div className="h-full rounded-full bg-brand" style={{ width: `${(u.totalRequests / max) * 100}%` }} />
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-medium tabular-nums text-ink-strong">{u.totalRequests.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-ink-muted">{t.reads.toLocaleString()}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-ink-muted">{t.writes.toLocaleString()}</td>
                      <td className={`px-5 py-3 text-right tabular-nums ${t.errors ? 'text-notion-red-fg' : 'text-ink-muted'}`}>{pct(t.errors, t.reads + t.writes)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ secret modal */

function SecretModal({ secret, onClose }: { secret: RevealedSecret; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = () => {
    void navigator.clipboard?.writeText(secret.value).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const usage =
    secret.kind === 'key'
      ? `export DI_API_KEY=${secret.value}

curl -H "Authorization: Bearer $DI_API_KEY" ${API_URL}/me`
      : `# Store as an environment variable in your receiver
DI_WEBHOOK_SECRET=${secret.value}

# Verify every request
verifyWebhookSignature(process.env.DI_WEBHOOK_SECRET, rawBody, req.header('di-signature'))`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-window">
        <div className="border-b border-surface-line px-6 py-4">
          <p className="text-base font-semibold text-ink-strong">{secret.title}</p>
          <p className="mt-1 text-sm text-ink-muted">
            Copy it now and store it somewhere safe. For your security, <strong className="text-ink-strong">it won't be shown again</strong>.
          </p>
        </div>
        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center gap-2 rounded-lg border border-notion-yellow-fg/40 bg-notion-yellow-bg/60 p-2 pl-3">
            <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-ink-strong">{secret.value}</code>
            <button type="button" onClick={copy} className={`${btnPrimary} shrink-0 py-1.5 text-xs`}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <CodeBlock label={secret.kind === 'key' ? 'Try it' : 'Verify deliveries'} code={usage} />
          {secret.kind === 'webhook' && (
            <a href="/docs#webhooks" className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
              Full verification guide <ArrowRightIcon className="h-3 w-3" />
            </a>
          )}
        </div>
        <div className="flex justify-end border-t border-surface-line px-6 py-3.5">
          <button type="button" onClick={onClose} className={btnPrimary}>
            I've saved it
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ team */

function TeamView({ session, fail }: { session: AuthSession; fail: (message: string) => void }) {
  const [members, setMembers] = useState<OrgMemberSummary[]>([]);
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<OrgRole>('developer');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const isOrgAdmin = session.role === 'org_admin';

  const load = useCallback(async () => {
    try {
      const data = await authApi.listMembers();
      setMembers(data.members);
      setInvites(data.invites);
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not load team members.');
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleInvite(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await authApi.inviteMember(email.trim(), role);
      setEmail('');
      if (res.addedDirectly) {
        setNotice('Existing user added to your organization.');
      } else if (res.invite) {
        const link = `${window.location.origin}/developer?invite=${res.invite.token}`;
        setNotice(`Invite created. Share this link: ${link}`);
      }
      await load();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not invite member.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(userId: string) {
    try {
      await authApi.removeMember(userId);
      await load();
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not remove member.');
    }
  }

  return (
    <>
      <PageHeader
        title={`Team · ${session.org.name}`}
        description="Manage who has access to this organization's workspace, API keys, and webhooks."
      />

      {isOrgAdmin && (
        <Panel title="Invite a teammate">
          <form onSubmit={handleInvite} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="flex-1">
              <span className="text-xs font-medium text-ink-muted">Email</span>
              <input
                type="email"
                className={`${inputClass} mt-1`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@company.com"
                required
              />
            </label>
            <label className="sm:w-44">
              <span className="text-xs font-medium text-ink-muted">Role</span>
              <select
                className={`${inputClass} mt-1`}
                value={role}
                onChange={(e) => setRole(e.target.value as OrgRole)}
              >
                <option value="developer">Developer</option>
                <option value="org_admin">Org admin</option>
              </select>
            </label>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? 'Sending…' : 'Invite'}
            </button>
          </form>
          {notice && (
            <p className="mt-3 break-all rounded-lg bg-notion-green-bg px-3 py-2 text-xs text-notion-green-fg">{notice}</p>
          )}
        </Panel>
      )}

      <Panel title={`Members (${members.length})`}>
        <div className="divide-y divide-surface-line">
          {members.map((m) => (
            <div key={m.userId} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink-strong">
                  {m.name} {m.userId === session.user.id ? <span className="text-xs font-normal text-ink-faint">(you)</span> : null}
                </p>
                <p className="truncate text-xs text-ink-muted">{m.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-surface-sidebar px-2.5 py-0.5 text-[11px] font-medium text-ink">
                  {m.role === 'org_admin' ? 'Org admin' : 'Developer'}
                </span>
                {isOrgAdmin && m.userId !== session.user.id && (
                  <button type="button" onClick={() => void handleRemove(m.userId)} className={btnDanger}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {invites.length > 0 && (
        <Panel title={`Pending invites (${invites.length})`}>
          <div className="divide-y divide-surface-line text-xs">
            {invites.map((inv) => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <div>
                  <p className="font-medium text-ink-strong">{inv.email}</p>
                  <p className="font-mono text-[11px] text-ink-faint">
                    {window.location.origin}/developer?invite={inv.token}
                  </p>
                </div>
                <span className="rounded-full bg-notion-yellow-bg px-2 py-0.5 text-[11px] font-medium text-[#89632a]">
                  {inv.role}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ platform super admin */

const roleBadge = (role: OrgRole) => (role === 'org_admin' ? 'Admin' : 'Member');

function PlatformAdminView({ fail }: { fail: (message: string) => void }) {
  const [data, setData] = useState<PlatformAdminOverview | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedOrg, setExpandedOrg] = useState<string>();

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await getPlatformAdminOverview());
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not load platform overview.');
    } finally {
      setRefreshing(false);
    }
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  const needle = query.trim().toLowerCase();
  const orgs = useMemo(
    () =>
      (data?.organizations ?? [])
        .filter((o) => !needle || o.name.toLowerCase().includes(needle) || o.members.some((m) => m.email.toLowerCase().includes(needle)))
        .sort((a, b) => (b.lastActivityAt ?? b.createdAt).localeCompare(a.lastActivityAt ?? a.createdAt)),
    [data, needle],
  );
  const users = useMemo(
    () =>
      (data?.users ?? []).filter(
        (u) =>
          !needle ||
          u.name.toLowerCase().includes(needle) ||
          u.email.toLowerCase().includes(needle) ||
          u.orgs.some((o) => o.orgName.toLowerCase().includes(needle)),
      ),
    [data, needle],
  );
  const recent = useMemo(
    () =>
      (data?.recentDocuments ?? []).filter(
        (d) =>
          !needle ||
          d.filename.toLowerCase().includes(needle) ||
          (d.orgName ?? '').toLowerCase().includes(needle) ||
          (d.uploadedByName ?? '').toLowerCase().includes(needle),
      ),
    [data, needle],
  );

  return (
    <>
      <PageHeader
        title="Platform overview"
        description="Every organization, user, document, and API call across the platform."
        action={
          <div className="flex items-center gap-2">
            <a
              href="/workspace"
              className="rounded-lg border border-surface-line bg-white px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-surface-hover"
            >
              Open all documents
            </a>
            <button
              type="button"
              onClick={() => void load()}
              disabled={refreshing}
              className="rounded-lg bg-ink-strong px-3 py-1.5 text-sm font-medium text-white transition hover:bg-ink disabled:opacity-50"
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        }
      />

      {!data ? (
        <Panel>
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <SpinnerIcon className="h-4 w-4" /> Loading platform metrics…
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Organizations" value={data.totals.organizations.toLocaleString()} hint="Tenant workspaces" />
            <StatCard label="Users" value={data.totals.users.toLocaleString()} hint="Registered accounts" />
            <StatCard
              label="Documents"
              value={data.totals.documents.toLocaleString()}
              hint={`${formatBytes(data.totals.storageBytes)} stored`}
            />
            <StatCard label="API requests (30 days)" value={data.totals.requests.toLocaleString()} hint="Metered across all keys" />
            <StatCard label="API keys" value={data.totals.apiKeys.toLocaleString()} hint="Issued platform-wide" />
            <StatCard label="Webhooks" value={data.totals.webhooks.toLocaleString()} hint="Registered endpoints" />
          </div>

          <label className="flex items-center gap-2 rounded-lg border border-surface-line bg-white px-3 py-2 shadow-card focus-within:border-brand">
            <SearchIcon className="h-4 w-4 shrink-0 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search organizations, users, emails, or documents"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink-strong placeholder:text-ink-faint focus:outline-none"
            />
          </label>

          <Panel title={`Organizations (${orgs.length})`} description="Click an organization to see its members." padded={false}>
            {orgs.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-muted">No organizations match.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line bg-surface-soft/60 text-ink-faint">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Organization</th>
                      <th className="px-3 py-2.5 font-semibold">Members</th>
                      <th className="px-3 py-2.5 font-semibold">Documents</th>
                      <th className="px-3 py-2.5 font-semibold">Active keys</th>
                      <th className="px-3 py-2.5 font-semibold">Webhooks</th>
                      <th className="px-3 py-2.5 font-semibold">Requests (30d)</th>
                      <th className="px-5 py-2.5 font-semibold">Last activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-line">
                    {orgs.map((org) => {
                      const open = expandedOrg === org.id;
                      return (
                        <Fragment key={org.id}>
                          <tr
                            onClick={() => setExpandedOrg(open ? undefined : org.id)}
                            className={`cursor-pointer transition hover:bg-surface-soft ${open ? 'bg-surface-soft' : ''}`}
                          >
                            <td className="px-5 py-3">
                              <p className="flex items-center gap-1.5 font-semibold text-ink-strong">
                                <span className={`text-ink-faint transition ${open ? 'rotate-90' : ''}`}>›</span>
                                {org.name}
                              </p>
                              <p className="pl-3 text-[11px] text-ink-faint">Created {formatDate(org.createdAt)}</p>
                            </td>
                            <td className="px-3 py-3">{org.memberCount}</td>
                            <td className="px-3 py-3">
                              {org.documentCount}
                              {org.storageBytes ? <span className="text-ink-faint"> · {formatBytes(org.storageBytes)}</span> : null}
                            </td>
                            <td className="px-3 py-3">{org.keyCount}</td>
                            <td className="px-3 py-3">{org.webhookCount}</td>
                            <td className="px-3 py-3">{org.requests.toLocaleString()}</td>
                            <td className="px-5 py-3 text-ink-muted">{org.lastActivityAt ? formatDate(org.lastActivityAt) : 'No activity yet'}</td>
                          </tr>
                          {open ? (
                            <tr className="bg-surface-soft/60">
                              <td colSpan={7} className="px-5 pb-4 pt-1">
                                {org.members.length === 0 ? (
                                  <p className="text-xs text-ink-muted">No members.</p>
                                ) : (
                                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {org.members.map((m) => (
                                      <div key={m.userId} className="flex items-center justify-between gap-2 rounded-lg border border-surface-line bg-white px-3 py-2">
                                        <div className="min-w-0">
                                          <p className="truncate text-xs font-semibold text-ink-strong">{m.name}</p>
                                          <p className="truncate text-[11px] text-ink-muted">{m.email}</p>
                                        </div>
                                        <span className="shrink-0 rounded-full bg-surface-sidebar px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                                          {roleBadge(m.role)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title={`Users (${users.length})`} padded={false}>
            {users.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-muted">No users match.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line bg-surface-soft/60 text-ink-faint">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">User</th>
                      <th className="px-3 py-2.5 font-semibold">Organizations</th>
                      <th className="px-3 py-2.5 font-semibold">Uploads</th>
                      <th className="px-3 py-2.5 font-semibold">Last upload</th>
                      <th className="px-5 py-2.5 font-semibold">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-line">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-5 py-3">
                          <p className="font-semibold text-ink-strong">{u.name}</p>
                          <p className="text-[11px] text-ink-muted">{u.email}</p>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            {u.orgs.length === 0 ? (
                              <span className="text-ink-faint">None</span>
                            ) : (
                              u.orgs.map((o) => (
                                <span key={o.orgId} className="rounded-full bg-surface-sidebar px-2 py-0.5 text-[11px] text-ink-muted">
                                  {o.orgName} · {roleBadge(o.role)}
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3">{u.documentCount}</td>
                        <td className="px-3 py-3 text-ink-muted">{u.lastUploadAt ? formatDate(u.lastUploadAt) : '—'}</td>
                        <td className="px-5 py-3 text-ink-muted">{formatDate(u.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Recent uploads" description="The latest documents uploaded anywhere on the platform." padded={false}>
            {recent.length === 0 ? (
              <p className="px-5 py-6 text-sm text-ink-muted">No documents match.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-surface-line bg-surface-soft/60 text-ink-faint">
                    <tr>
                      <th className="px-5 py-2.5 font-semibold">Document</th>
                      <th className="px-3 py-2.5 font-semibold">Organization</th>
                      <th className="px-3 py-2.5 font-semibold">Uploaded by</th>
                      <th className="px-3 py-2.5 font-semibold">Status</th>
                      <th className="px-5 py-2.5 font-semibold">Uploaded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-line">
                    {recent.map((d) => (
                      <tr key={d.id}>
                        <td className="max-w-[280px] px-5 py-3">
                          <a href={`/workspace/${d.id}`} className="block truncate font-semibold text-brand hover:underline" title={d.filename}>
                            {d.filename}
                          </a>
                          <p className="text-[11px] text-ink-faint">{formatBytes(d.sizeBytes)}</p>
                        </td>
                        <td className="px-3 py-3">{d.orgName ?? <span className="text-ink-faint">Unassigned</span>}</td>
                        <td className="px-3 py-3">{d.uploadedByName ?? <span className="text-ink-faint">API or unknown</span>}</td>
                        <td className="px-3 py-3">
                          <StatusTag status={d.status} />
                        </td>
                        <td className="px-5 py-3 text-ink-muted">{formatDate(d.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </>
  );
}

