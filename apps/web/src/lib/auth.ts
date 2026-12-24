import { useCallback, useEffect, useState } from 'react';
import type { AuthSession, OrgInvite, OrgMemberSummary, OrgRole } from 'shared-types';
import { apiPath } from '../api';

async function authFetch<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const res = await fetch(apiPath(path), {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const payload = (await res.json().catch(() => undefined)) as
    | { success: true; data: T }
    | { success: false; error: { message: string } }
    | undefined;
  if (!res.ok || !payload || !payload.success) {
    throw new Error(payload && 'error' in payload ? payload.error.message : `Request failed (HTTP ${res.status})`);
  }
  return payload.data;
}

export const authApi = {
  me: () => authFetch<{ authenticated: boolean; session: AuthSession | null }>('GET', '/auth/me'),
  signup: (input: { email: string; password: string; name: string; orgName?: string; inviteToken?: string }) =>
    authFetch<{ session: AuthSession; token: string }>('POST', '/auth/signup', input),
  login: (input: { email: string; password: string }) =>
    authFetch<{ session: AuthSession; token: string }>('POST', '/auth/login', input),
  adminLogin: (key: string) => authFetch<{ session: AuthSession }>('POST', '/auth/admin/login', { key }),
  logout: () => authFetch<{ loggedOut: boolean }>('POST', '/auth/logout'),
  switchOrg: (orgId: string) => authFetch<{ session: AuthSession; token: string }>('POST', '/auth/switch-org', { orgId }),
  listMembers: () => authFetch<{ members: OrgMemberSummary[]; invites: OrgInvite[] }>('GET', '/orgs/current/members'),
  inviteMember: (email: string, role: OrgRole) =>
    authFetch<{ invited: boolean; addedDirectly: boolean; invite?: OrgInvite }>('POST', '/orgs/current/invites', { email, role }),
  removeMember: (userId: string) => authFetch<{ removed: boolean }>('DELETE', `/orgs/current/members/${userId}`),
};

const AUTH_EVENT = 'di:auth-session';

function broadcastSession(session: AuthSession | null) {
  window.dispatchEvent(new CustomEvent<AuthSession | null>(AUTH_EVENT, { detail: session }));
}

export function useAuthSession() {
  const [session, setLocalSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const setSession = useCallback((next: AuthSession | null) => {
    setLocalSession(next);
    broadcastSession(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await authApi.me();
      setLocalSession(data.authenticated ? data.session : null);
    } catch {
      setLocalSession(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onChange = (e: Event) => {
      setLocalSession((e as CustomEvent<AuthSession | null>).detail);
      setLoading(false);
    };
    window.addEventListener(AUTH_EVENT, onChange);
    return () => window.removeEventListener(AUTH_EVENT, onChange);
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout().catch(() => undefined);
    setSession(null);
  }, [setSession]);

  return { session, setSession, loading, refresh, logout };
}
