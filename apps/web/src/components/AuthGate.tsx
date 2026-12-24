import { useState, type FormEvent } from 'react';
import type { AuthSession } from 'shared-types';
import { authApi } from '../lib/auth';

const inputClass =
  'w-full rounded-lg border border-surface-line bg-white px-3.5 py-2.5 text-sm text-ink-strong outline-none transition placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/15';

export function AuthGate({
  title,
  subtitle,
  onAuthenticated,
}: {
  title: string;
  subtitle: string;
  onAuthenticated: (session: AuthSession) => void;
}) {
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const inviteFromUrl = params.get('invite') ?? '';
  const [mode, setMode] = useState<'login' | 'signup' | 'admin'>(inviteFromUrl || params.has('signup') ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [adminToken, setAdminToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'admin') {
        const res = await authApi.adminLogin(adminToken.trim());
        setAdminToken('');
        onAuthenticated(res.session);
        return;
      }
      if (mode === 'signup') {
        const res = await authApi.signup({
          email,
          password,
          name,
          ...(orgName.trim() ? { orgName: orgName.trim() } : {}),
          ...(inviteFromUrl.trim() ? { inviteToken: inviteFromUrl.trim() } : {}),
        });
        onAuthenticated(res.session);
      } else {
        const res = await authApi.login({ email, password });
        onAuthenticated(res.session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.');
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: 'login' | 'signup' | 'admin') {
    setMode(next);
    setError(null);
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl items-center px-6 py-12">
      <div className="grid w-full items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,430px)]">
        {/* Left column — product overview */}
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-surface-line bg-white px-3 py-1 text-xs font-medium text-ink-muted shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            Secure workspace access
          </span>

          <h1 className="mt-5 text-3xl font-bold tracking-tight text-ink-strong md:text-4xl">{title}</h1>
          <p className="mt-3 max-w-lg text-base leading-7 text-ink-muted">{subtitle}</p>

          <dl className="mt-8 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-notion-blue-bg text-notion-blue-fg">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </div>
              <div>
                <dt className="text-sm font-semibold text-ink-strong">Private organization workspace</dt>
                <dd className="mt-0.5 text-sm leading-6 text-ink-muted">
                  Documents, structured extractions, audit runs, and API keys stay isolated to your organization.
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-notion-green-bg text-notion-green-fg">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div>
                <dt className="text-sm font-semibold text-ink-strong">Team collaboration &amp; roles</dt>
                <dd className="mt-0.5 text-sm leading-6 text-ink-muted">
                  Invite teammates as administrators or developers and manage access from one place.
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-notion-purple-bg text-notion-purple-fg">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="16 18 22 12 16 6" />
                  <polyline points="8 6 2 12 8 18" />
                </svg>
              </div>
              <div>
                <dt className="text-sm font-semibold text-ink-strong">Built for developers</dt>
                <dd className="mt-0.5 text-sm leading-6 text-ink-muted">
                  Issue scoped API keys, subscribe to signed webhooks, and track usage in real time.
                </dd>
              </div>
            </div>
          </dl>
        </div>

        {/* Right column — auth card */}
        <div>
          <div className="rounded-2xl border border-surface-line bg-white p-7 shadow-window">
            {mode !== 'admin' ? (
              <>
                <div className="mb-5">
                  <h2 className="text-lg font-semibold text-ink-strong">
                    {mode === 'login' ? 'Welcome back' : 'Create your account'}
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    {mode === 'login'
                      ? 'Enter your credentials to access your workspace.'
                      : 'Get started with a private workspace for your team.'}
                  </p>
                </div>

                <div className="flex rounded-lg bg-surface-soft p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`flex-1 rounded-md py-2 transition ${
                      mode === 'login' ? 'bg-white text-ink-strong shadow-sm' : 'text-ink-muted hover:text-ink-strong'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`flex-1 rounded-md py-2 transition ${
                      mode === 'signup' ? 'bg-white text-ink-strong shadow-sm' : 'text-ink-muted hover:text-ink-strong'
                    }`}
                  >
                    Create account
                  </button>
                </div>
              </>
            ) : (
              <div className="mb-5 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-ink-strong">Operator sign in</h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Sign in with your platform administrator key.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-xs font-medium text-ink-muted hover:text-ink-strong"
                >
                  Back
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'admin' ? (
                <label className="block">
                  <span className="text-xs font-medium text-ink-strong">Administrator key</span>
                  <input
                    type="password"
                    className={`${inputClass} mt-1.5`}
                    value={adminToken}
                    onChange={(e) => setAdminToken(e.target.value)}
                    placeholder="Enter administrator key"
                    autoComplete="off"
                    required
                    autoFocus
                  />
                </label>
              ) : (
                <>
                  {mode === 'signup' && inviteFromUrl && (
                    <div className="rounded-lg border border-notion-blue-fg/20 bg-notion-blue-bg px-3.5 py-2.5 text-xs text-notion-blue-fg">
                      You&apos;ve been invited to join an organization. Create your account below to accept.
                    </div>
                  )}

                  {mode === 'signup' && (
                    <>
                      <label className="block">
                        <span className="text-xs font-medium text-ink-strong">Full name</span>
                        <input
                          className={`${inputClass} mt-1.5`}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Alex Rivera"
                          autoComplete="name"
                          required
                          autoFocus
                        />
                      </label>
                      {!inviteFromUrl && (
                        <label className="block">
                          <span className="text-xs font-medium text-ink-strong">
                            Organization <span className="font-normal text-ink-faint">(optional)</span>
                          </span>
                          <input
                            className={`${inputClass} mt-1.5`}
                            value={orgName}
                            onChange={(e) => setOrgName(e.target.value)}
                            placeholder="Acme Corp"
                            autoComplete="organization"
                          />
                        </label>
                      )}
                    </>
                  )}

                  <label className="block">
                    <span className="text-xs font-medium text-ink-strong">Work email</span>
                    <input
                      type="email"
                      className={`${inputClass} mt-1.5`}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      autoComplete="email"
                      required
                      autoFocus={mode === 'login'}
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-ink-strong">Password</span>
                    <div className="relative mt-1.5">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        className={`${inputClass} pr-14`}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                        minLength={mode === 'signup' ? 8 : 1}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-ink-muted hover:text-ink-strong"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                  </label>
                </>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-notion-red-fg/25 bg-notion-red-bg px-3.5 py-2.5 text-xs text-notion-red-fg"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-ink-strong px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy
                  ? 'Please wait…'
                  : mode === 'admin'
                    ? 'Continue as operator'
                    : mode === 'signup'
                      ? 'Create account'
                      : 'Sign in'}
              </button>
            </form>
          </div>

          {mode !== 'admin' && (
            <p className="mt-4 text-center text-xs text-ink-faint">
              Platform operator?{' '}
              <button
                type="button"
                onClick={() => switchMode('admin')}
                className="font-medium text-ink-muted underline-offset-2 hover:text-ink-strong hover:underline"
              >
                Sign in with administrator key
              </button>
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
