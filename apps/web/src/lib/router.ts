import { useEffect, useSyncExternalStore } from 'react';

const NAVIGATE_EVENT = 'app:navigate';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
}

/** Current pathname, re-rendering on navigation and browser back/forward. */
export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

export function navigate(to: string, options: { replace?: boolean } = {}) {
  if (to === window.location.pathname + window.location.search + window.location.hash) return;
  const samePath = to.split(/[?#]/)[0] === window.location.pathname;
  const hash = to.includes('#') ? to.slice(to.indexOf('#') + 1) : '';
  window.history[options.replace ? 'replaceState' : 'pushState'](null, '', to);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
  if (hash) {
    // The target section only exists after the new route renders.
    window.setTimeout(() => {
      const target = document.getElementById(decodeURIComponent(hash));
      if (target) target.scrollIntoView({ behavior: samePath ? 'smooth' : 'auto' });
      else if (!samePath) window.scrollTo({ top: 0 });
    }, 0);
  } else if (!samePath) {
    window.scrollTo({ top: 0 });
  }
}

/**
 * Routes plain `<a href="/...">` clicks through the client router so any component can link
 * to an app page without importing it. API links, new-tab clicks, and downloads load normally.
 */
export function useLinkInterception() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a');
      if (!anchor || anchor.target || anchor.hasAttribute('download')) return;
      const href = anchor.getAttribute('href');
      if (!href || !href.startsWith('/') || href.startsWith('//') || href.startsWith('/api')) return;
      event.preventDefault();
      navigate(href);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
}

export type WorkspaceTab = 'overview' | 'extracted' | 'fields' | 'audit' | 'jobs' | 'json';

export const WORKSPACE_TABS: readonly WorkspaceTab[] = ['overview', 'extracted', 'fields', 'audit', 'jobs', 'json'];

const LEGACY_TABS: Record<string, WorkspaceTab> = {
  pages: 'extracted',
  text: 'extracted',
  tables: 'extracted',
  evidence: 'extracted',
  ai: 'fields',
  agents: 'audit',
};

export interface WorkspaceRoute {
  documentId?: string;
  tab: WorkspaceTab;
  isDemo?: boolean;
}

/** `/workspace` or `/demo` (with optional `/:documentId` and `/:tab`). Returns null for other paths. */
export function parseWorkspaceRoute(path: string): WorkspaceRoute | null {
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'workspace' && parts[0] !== 'demo') return null;
  const isDemo = parts[0] === 'demo';
  const documentId = parts[1] ? decodeURIComponent(parts[1]) : undefined;
  const rawTab = parts[2];
  const tab = (rawTab && LEGACY_TABS[rawTab]) || (WORKSPACE_TABS.find((t) => t === rawTab) ?? 'overview');
  return { documentId, tab, isDemo };
}

export function workspacePath(documentId?: string, tab: WorkspaceTab = 'overview'): string {
  const prefix = typeof window !== 'undefined' && (window.location.pathname === '/demo' || window.location.pathname.startsWith('/demo/')) ? '/demo' : '/workspace';
  if (!documentId) return prefix;
  const base = `${prefix}/${encodeURIComponent(documentId)}`;
  return tab === 'overview' ? base : `${base}/${tab}`;
}
