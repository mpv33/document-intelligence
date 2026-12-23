import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createAuditConfig,
  deleteAuditConfig,
  listAuditConfigs,
  listAuditRuns,
  reviewAuditFinding,
  runAudit,
  updateAuditConfig,
} from '../api';
import type {
  AuditConfig,
  AuditConfigInput,
  AuditFinding,
  AuditOutcome,
  AuditReviewStatus,
  AuditRuleOutcome,
  AuditRun,
  AuditSeverity,
  EvidenceRef,
  NormalizedDocument,
} from '../types';
import {
  type AuditSchema,
  BLANK_SCHEMA,
  SEVERITIES,
  SchemaFormEditor,
  configToSchema,
  getUseCasePresets,
  schemaToConfig,
} from './AuditBuilder';
import { ChevronRightIcon, SpinnerIcon } from './icons';

const DECISION: Record<AuditOutcome, { label: string; tone: string }> = {
  passed: { label: 'Pass', tone: 'bg-notion-green-bg text-notion-green-fg' },
  passed_with_findings: { label: 'Pass with exceptions', tone: 'bg-notion-yellow-bg text-[#89632a]' },
  incomplete: { label: 'Needs manual review', tone: 'bg-notion-orange-bg text-notion-orange-fg' },
  failed: { label: 'Fail', tone: 'bg-notion-red-bg text-notion-red-fg' },
};

const SEVERITY_TONE: Record<AuditSeverity, string> = {
  critical: 'bg-notion-red-bg text-notion-red-fg',
  high: 'bg-notion-red-bg text-notion-red-fg',
  medium: 'bg-notion-orange-bg text-notion-orange-fg',
  low: 'bg-notion-yellow-bg text-[#89632a]',
  info: 'bg-notion-gray-bg text-notion-gray-fg',
};

const CHECK_ICON: Record<AuditRuleOutcome, { icon: string; tone: string }> = {
  passed: { icon: '✓', tone: 'text-notion-green-fg' },
  failed: { icon: '✕', tone: 'text-notion-red-fg' },
  skipped: { icon: '–', tone: 'text-ink-faint' },
  error: { icon: '!', tone: 'text-notion-orange-fg' },
};

const REVIEWED_LABEL: Record<Exclude<AuditReviewStatus, 'open'>, string> = {
  confirmed: 'Confirmed',
  dismissed: 'Dismissed',
  resolved: 'Resolved',
};

const capitalize = (s: string) => s[0]!.toUpperCase() + s.slice(1);

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function rawConfigJson(config: AuditConfigInput): string {
  return JSON.stringify(
    {
      name: config.name,
      extractionSchema: config.extractionSchema,
      rules: config.rules.map(({ version: _v, ...rule }) => rule),
      thresholds: config.thresholds,
      dateOrder: config.dateOrder ?? 'auto',
    },
    null,
    2,
  );
}

/** Readable text for a value. Empty values become "Not found". */
function displayValue(value: unknown): string {
  if (value === undefined || value === null || value === '') return 'Not found';
  if (Array.isArray(value)) return value.map(String).join(', ');
  return String(value);
}

function hasRawValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

const control =
  'rounded-lg border border-surface-line bg-white px-2.5 py-1.5 text-[13px] text-ink-strong focus:border-brand focus:outline-none';

const PRESET_TONE: Record<string, string> = {
  resume: 'bg-notion-blue-bg text-notion-blue-fg',
  invoice: 'bg-notion-green-bg text-notion-green-fg',
  contract: 'bg-notion-purple-bg text-notion-purple-fg',
  kyc: 'bg-notion-orange-bg text-notion-orange-fg',
  'bank-statement': 'bg-notion-blue-bg text-notion-blue-fg',
  'purchase-order': 'bg-notion-yellow-bg text-[#89632a]',
  'insurance-claim': 'bg-notion-red-bg text-notion-red-fg',
};

function PresetIcon({ id, className = 'h-3.5 w-3.5' }: { id?: string; className?: string }) {
  const props = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };
  switch (id) {
    case 'resume':
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      );
    case 'invoice':
      return (
        <svg {...props}>
          <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3z" />
          <path d="M9 8h6M9 12h6M9 16h4" />
        </svg>
      );
    case 'contract':
      return (
        <svg {...props}>
          <path d="M6 3h9l4 4v14H6V3z" />
          <path d="M14 3v5h5M9 13h6M9 17h4" />
        </svg>
      );
    case 'kyc':
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="11" r="2" />
          <path d="M6.5 16a3.5 3.5 0 0 1 5 0M14 10h4M14 14h3" />
        </svg>
      );
    case 'bank-statement':
      return (
        <svg {...props}>
          <path d="M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 18h18M12 3 3 8h18l-9-5z" />
        </svg>
      );
    case 'purchase-order':
      return (
        <svg {...props}>
          <path d="M6 7h12l-1 13H7L6 7z" />
          <path d="M9 7V5a3 3 0 0 1 6 0v2" />
        </svg>
      );
    case 'insurance-claim':
      return (
        <svg {...props}>
          <path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3z" />
          <path d="m9.5 12 1.8 1.8 3.5-3.8" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <rect x="4" y="4" width="7" height="7" rx="1.5" />
          <rect x="13" y="4" width="7" height="7" rx="1.5" />
          <rect x="4" y="13" width="7" height="7" rx="1.5" />
          <rect x="13" y="13" width="7" height="7" rx="1.5" />
        </svg>
      );
  }
}

function PresetMenu({
  presets,
  activeId,
  onSelect,
}: {
  presets: ReturnType<typeof getUseCasePresets>;
  activeId?: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = presets.find((p) => p.id === activeId);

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
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={`${control} inline-flex items-center gap-1.5 font-medium hover:bg-surface-sidebar`}
      >
        <PresetIcon id={active?.id} className="h-3.5 w-3.5 text-brand" />
        <span>{active ? `Template: ${active.label.split(' · ')[0]}` : 'Use a template'}</span>
        <span className="text-[11px] text-ink-faint">▾</span>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 z-30 mt-1.5 w-80 overflow-hidden rounded-xl border border-surface-line bg-white shadow-window sm:w-96"
        >
          <div className="border-b border-surface-line bg-surface-soft px-3 py-2">
            <p className="text-xs font-semibold text-ink-strong">Starting templates</p>
            <p className="text-[11px] text-ink-faint">Loads into the editor — customize any field or rule before running.</p>
          </div>
          <div className="max-h-80 divide-y divide-surface-line overflow-y-auto">
            {presets.map((preset) => {
              const isSelected = preset.id === activeId;
              const fieldCount = preset.schema.fields?.length ?? 0;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelect(preset.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition hover:bg-surface-sidebar ${
                    isSelected ? 'bg-brand-soft/40' : ''
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${PRESET_TONE[preset.id] ?? 'bg-surface-sidebar text-ink-muted'}`}
                  >
                    <PresetIcon id={preset.id} className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ink-strong">
                      {preset.label}
                      {isSelected ? <span className="ml-1.5 text-[11px] font-semibold text-brand">Active</span> : null}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">{preset.summary}</p>
                  </div>
                  <span className="shrink-0 rounded bg-surface-sidebar px-1.5 py-0.5 text-[11px] text-ink-faint">
                    {fieldCount} fields
                  </span>
                </button>
              );
            })}
          </div>
          <div className="border-t border-surface-line bg-surface-soft p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelect('blank');
                setOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink-muted transition hover:bg-white hover:text-ink-strong"
            >
              <span className="font-medium">+ Blank audit</span>
              <span className="text-[11px] text-ink-faint">Start from scratch</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AuditPanel({ documentId, result }: { documentId: string; result: NormalizedDocument }) {
  const presets = useMemo(() => getUseCasePresets(), []);
  const [configs, setConfigs] = useState<AuditConfig[]>([]);
  const [selectedId, setSelectedId] = useState('new');
  const [activePresetId, setActivePresetId] = useState<string>();
  const [mode, setMode] = useState<'visual' | 'json'>('visual');
  const [schema, setSchema] = useState<AuditSchema>(BLANK_SCHEMA);
  const [jsonText, setJsonText] = useState(JSON.stringify(BLANK_SCHEMA, null, 2));
  const [dirty, setDirty] = useState(false);

  const [runs, setRuns] = useState<AuditRun[]>([]);
  const [view, setView] = useState<'run' | 'history'>('run');
  const [runId, setRunId] = useState<string>();
  const [historyRunId, setHistoryRunId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();

  const evidenceById = useMemo(() => new Map(result.evidence.map((item) => [item.id, item])), [result.evidence]);
  const selectedConfig = configs.find((c) => c.id === selectedId);
  const activeRun = runs.find((run) => run.id === runId);
  const historyRun = runs.find((run) => run.id === historyRunId) ?? runs[0];

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [nextConfigs, nextRuns] = await Promise.all([listAuditConfigs(), listAuditRuns(documentId)]);
      setConfigs(nextConfigs);
      setRuns(nextRuns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load audit data.');
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadSchema = (next: AuditSchema, id = 'new') => {
    setSelectedId(id);
    setSchema(next);
    setJsonText(JSON.stringify(next, null, 2));
    setMode('visual');
    setDirty(false);
    setError(undefined);
  };

  const confirmDiscard = () => !dirty || window.confirm('Discard your unsaved changes?');

  const handlePreset = (id: string) => {
    if (!confirmDiscard()) return;
    const preset = presets.find((p) => p.id === id);
    setActivePresetId(preset?.id);
    setView('run');
    loadSchema(structuredClone(preset ? preset.schema : BLANK_SCHEMA));
  };

  const handleSaved = (id: string) => {
    if (!confirmDiscard()) return;
    setActivePresetId(undefined);
    setView('run');
    if (id === 'new') return loadSchema(structuredClone(BLANK_SCHEMA));
    const config = configs.find((c) => c.id === id);
    if (!config) return;
    const asSchema = configToSchema(config);
    if (asSchema) return loadSchema(asSchema, id);
    setSelectedId(id);
    setJsonText(rawConfigJson(config));
    setMode('json');
    setDirty(false);
    setError(undefined);
  };

  const switchMode = (next: 'visual' | 'json') => {
    if (next === mode) return;
    setError(undefined);
    if (next === 'json') {
      setJsonText(JSON.stringify(schema, null, 2));
      setMode('json');
      return;
    }
    try {
      const parsed = JSON.parse(jsonText) as AuditSchema & Partial<AuditConfigInput>;
      const asSchema = Array.isArray(parsed.rules) ? configToSchema(parsed as AuditConfigInput) : parsed;
      if (!asSchema) {
        setError('This JSON uses engine rules the form cannot show (e.g. custom completeness). Keep editing it as JSON.');
        return;
      }
      setSchema(asSchema);
      setMode('visual');
    } catch {
      setError('Fix the JSON syntax before switching to the form.');
    }
  };

  const buildConfig = (): { config?: AuditConfigInput; error?: string } => {
    if (mode === 'visual') return schemaToConfig(schema);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return { error: 'Invalid JSON: check quotes, commas, and brackets.' };
    }
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as AuditConfigInput).rules)) {
      return { config: parsed as AuditConfigInput };
    }
    return schemaToConfig(parsed as AuditSchema);
  };

  const handleRun = async () => {
    setError(undefined);
    const built = buildConfig();
    if (!built.config) {
      setError(built.error ?? 'Invalid audit schema.');
      return;
    }
    setRunning(true);
    try {
      let config = selectedConfig ?? configs.find((c) => c.name === built.config!.name);
      if (!config) {
        config = await createAuditConfig(built.config);
        setConfigs((current) => [config!, ...current]);
      } else if (dirty || !selectedConfig) {
        config = await updateAuditConfig(config.id, built.config, config.version);
        setConfigs((current) => current.map((c) => (c.id === config!.id ? config! : c)));
      }
      setSelectedId(config.id);
      setDirty(false);
      const run = await runAudit(documentId, config.id, false);
      setRuns((current) => [run, ...current]);
      setRunId(run.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The audit failed to run.');
    } finally {
      setRunning(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedConfig || !window.confirm(`Delete the saved audit “${selectedConfig.name}”? Past reports are kept.`)) return;
    try {
      await deleteAuditConfig(selectedConfig.id);
      setConfigs((current) => current.filter((c) => c.id !== selectedConfig.id));
      loadSchema(structuredClone(BLANK_SCHEMA));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the audit.');
    }
  };

  const handleReview = async (targetRunId: string, finding: AuditFinding, status: AuditReviewStatus) => {
    try {
      const updated = await reviewAuditFinding(targetRunId, finding.id, { status });
      setRuns((current) => current.map((run) => (run.id === updated.id ? updated : run)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the review.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-xs text-ink-muted">
        <SpinnerIcon className="h-4 w-4" /> Loading…
      </div>
    );
  }

  const fieldList = schema.fields ?? [];
  const requiredCount = fieldList.filter((f) => f.required).length;
  const highCount = fieldList.filter((f) => f.severity === 'high' || f.severity === 'critical').length;

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {mode === 'visual' ? (
          <input
            value={schema.name ?? ''}
            onChange={(e) => {
              setSchema({ ...schema, name: e.target.value });
              setDirty(true);
            }}
            placeholder="Custom audit"
            aria-label="Audit name"
            style={{ width: `${Math.max(12, (schema.name ?? '').length + 2)}ch` }}
            className="mr-1 max-w-[320px] rounded-md border border-transparent bg-transparent px-1 py-1 text-[15px] font-semibold text-brand placeholder:text-brand/70 hover:border-surface-line focus:border-brand focus:bg-white focus:outline-none"
          />
        ) : (
          <span className="mr-1 px-1 text-[15px] font-semibold text-brand">JSON config</span>
        )}
        <PresetMenu presets={presets} activeId={activePresetId} onSelect={handlePreset} />
        {configs.length ? (
          <select value={selectedConfig ? selectedId : ''} onChange={(e) => handleSaved(e.target.value)} className={control} aria-label="Saved audits">
            <option value="" disabled>
              Saved audits ({configs.length})
            </option>
            {configs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · v{c.version}
              </option>
            ))}
          </select>
        ) : null}
        {runs.length ? (
          <button
            type="button"
            onClick={() => setView(view === 'history' ? 'run' : 'history')}
            aria-pressed={view === 'history'}
            className={`${control} font-medium ${view === 'history' ? 'border-brand bg-brand-soft text-brand' : 'hover:bg-surface-sidebar'}`}
          >
            History ({runs.length})
          </button>
        ) : null}
        <div className="ml-auto flex rounded-lg border border-surface-line bg-surface-sidebar p-0.5 text-xs">
          {(['visual', 'json'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                switchMode(m);
                setView('run');
              }}
              className={`rounded-md px-3 py-1 ${mode === m && view === 'run' ? 'bg-white font-medium text-ink-strong shadow-sm' : 'text-ink-muted'}`}
            >
              {m === 'visual' ? 'Form' : 'JSON'}
            </button>
          ))}
        </div>
      </div>

      {view === 'run' ? (
        <>
          {mode === 'visual' ? (
            <SchemaFormEditor
              schema={schema}
              onChange={(next) => {
                setSchema(next);
                setDirty(true);
              }}
            />
          ) : (
            <section className="rounded-xl border border-surface-line bg-white p-4">
              <p className="mb-1.5 text-xs text-ink-muted">
                Same schema as the form (<code>fields</code>, <code>crossChecks</code>, <code>textMustContain</code>,{' '}
                <code>textMustNotContain</code>, <code>aiCheck</code>, <code>failOn</code>, <code>dateOrder</code>). A raw engine config with{' '}
                <code>rules</code> is also accepted.
              </p>
              <textarea
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setDirty(true);
                }}
                spellCheck={false}
                className="h-80 w-full rounded-lg border border-surface-line bg-surface-soft p-3 font-mono text-xs leading-5 text-ink-strong focus:border-brand focus:outline-none"
              />
            </section>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {mode === 'visual' ? (
              <span className="rounded-full bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand">
                {fieldList.length} {fieldList.length === 1 ? 'field' : 'fields'} · {requiredCount} required · {highCount} high severity
              </span>
            ) : null}
            {selectedConfig ? (
              <button type="button" onClick={() => void handleDelete()} className="text-xs text-ink-faint hover:text-notion-red-fg">
                Delete saved audit
              </button>
            ) : null}
            <span className="ml-auto text-xs text-ink-faint">
              {running ? 'AI is reading the document and checking every rule…' : 'Saves this audit and runs it on the document'}
            </span>
            <button
              type="button"
              disabled={running}
              onClick={() => void handleRun()}
              className="flex items-center gap-1.5 rounded-lg bg-brand px-5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-50"
            >
              {running ? <SpinnerIcon className="h-3.5 w-3.5" /> : null}
              {running ? 'Auditing…' : 'Run audit'}
            </button>
          </div>

          {error ? <p className="whitespace-pre-line rounded-lg bg-notion-red-bg px-3 py-2 text-xs text-notion-red-fg">{error}</p> : null}

          {activeRun ? (
            <AuditReport run={activeRun} document={result} evidenceById={evidenceById} onReview={(f, s) => void handleReview(activeRun.id, f, s)} />
          ) : null}
        </>
      ) : (
        <div className="space-y-4">
          {error ? <p className="whitespace-pre-line rounded-lg bg-notion-red-bg px-3 py-2 text-xs text-notion-red-fg">{error}</p> : null}
          <section className="rounded-xl border border-surface-line bg-white p-3">
            <ul className="space-y-1">
              {runs.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => setHistoryRunId(run.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-surface-hover ${
                      run.id === historyRun?.id ? 'bg-surface-sidebar font-semibold' : ''
                    }`}
                  >
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${DECISION[run.summary.outcome].tone}`}>
                      {DECISION[run.summary.outcome].label}
                    </span>
                    <span className="text-ink-strong">{run.configSnapshot.name}</span>
                    <span className="text-xs text-ink-faint">
                      v{run.configVersion} · {run.summary.rules.passed}/{run.summary.rules.total} passed
                    </span>
                    <span className="ml-auto text-xs text-ink-faint">{formatTime(run.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {historyRun ? (
            <AuditReport run={historyRun} document={result} evidenceById={evidenceById} onReview={(f, s) => void handleReview(historyRun.id, f, s)} />
          ) : null}
        </div>
      )}
    </div>
  );
}

function AuditReport({
  run,
  document,
  evidenceById,
  onReview,
}: {
  run: AuditRun;
  document: NormalizedDocument;
  evidenceById: Map<string, EvidenceRef>;
  onReview: (finding: AuditFinding, status: AuditReviewStatus) => void;
}) {
  const decision = DECISION[run.summary.outcome];
  const { rules } = run.summary;
  const fieldConfidences = Object.values(run.fields)
    .map((f) => f.confidence)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
  const aiConfidence =
    run.summary.aiConfidence ??
    (fieldConfidences.length ? fieldConfidences.reduce((sum, c) => sum + c, 0) / fieldConfidences.length : undefined);
  const rank = (s: AuditSeverity) => SEVERITIES.indexOf(s);
  const active = run.findings.filter((f) => f.review.status === 'open' || f.review.status === 'confirmed').sort((a, b) => rank(b.severity) - rank(a.severity));
  const closed = run.findings.filter((f) => f.review.status === 'dismissed' || f.review.status === 'resolved');
  const extracted = Object.fromEntries(Object.entries(run.fields).map(([k, v]) => [k, v.value ?? null]));
  const normalizedValues = Object.fromEntries(
    Object.entries(run.fields)
      .filter(([, v]) => v.normalized !== undefined)
      .map(([k, v]) => [k, v.normalized]),
  );
  const [copied, setCopied] = useState(false);
  const [exceptionsOpen, setExceptionsOpen] = useState(false);

  const download = () => {
    const report = {
      document: { id: document.id, filename: document.source.filename },
      audit: { name: run.configSnapshot.name, version: run.configVersion, runId: run.id, at: run.createdAt },
      decision: decision.label,
      summary: run.summary,
      extracted,
      normalized: normalizedValues,
      checks: run.ruleResults.map((r) => ({
        check: run.configSnapshot.rules.find((rule) => rule.id === r.ruleId)?.name ?? r.ruleId,
        outcome: r.outcome,
        detail: r.message,
      })),
      exceptions: run.findings.map((f) => ({ severity: f.severity, title: f.title, detail: f.explanation, source: f.source, review: f.review.status })),
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = Object.assign(window.document.createElement('a'), {
      href: url,
      download: `audit-${document.source.filename.replace(/\.[^.]+$/, '')}-${run.createdAt.slice(0, 10)}.json`,
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
    <div className="overflow-hidden rounded-xl border border-surface-line bg-white shadow-card">
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 ${decision.tone}`}>
        <span className="text-sm font-semibold">{decision.label}</span>
        <span className="text-xs opacity-90">
          {rules.passed}/{rules.total} checks passed · {active.length} open exception{active.length === 1 ? '' : 's'}
        </span>
        {aiConfidence !== undefined ? (
          <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-semibold text-ink-strong">
            AI confidence {Math.round(aiConfidence * 100)}%
          </span>
        ) : null}
        <span className="ml-auto text-xs opacity-75">
          {run.configSnapshot.name} v{run.configVersion} · {formatTime(run.createdAt)}
        </span>
      </div>

      {run.warnings.length ? (
        <p className="border-t border-surface-line bg-notion-orange-bg px-4 py-1.5 text-xs text-notion-orange-fg">
          {run.warnings.map((w) => w.message).join(' ')}
        </p>
      ) : null}

      <details className="group border-t border-surface-line">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-xs font-semibold text-ink-strong transition hover:bg-surface-soft/70">
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open:rotate-90 group-open:text-brand" />
          All checks
          <span className="rounded-full bg-surface-sidebar px-2 py-0.5 text-[11px] font-medium text-ink-muted">{rules.total}</span>
        </summary>
        <ul className="space-y-1.5 border-t border-surface-line bg-surface-soft/30 px-4 py-3">
          {run.ruleResults.map((check) => {
            const rule = run.configSnapshot.rules.find((r) => r.id === check.ruleId);
            const icon = CHECK_ICON[check.outcome];
            return (
              <li key={check.ruleId} className="flex gap-2 text-xs">
                <span className={`w-3 shrink-0 text-center font-bold ${icon.tone}`}>{icon.icon}</span>
                <span className="w-52 shrink-0 truncate font-medium text-ink-strong" title={rule?.name}>
                  {rule?.name ?? check.ruleId}
                </span>
                <span className="text-ink-muted">{check.message}</span>
              </li>
            );
          })}
        </ul>
      </details>
    </div>

      {run.configSnapshot.extractionSchema.length ? (
        <section className="rounded-xl border border-surface-line bg-white">
          <div className="flex items-center justify-between border-b border-surface-line px-3.5 py-2">
            <p className="text-xs font-semibold text-ink-strong">Extracted data</p>
            <div className="flex gap-3 text-xs">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(JSON.stringify(extracted, null, 2));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="text-brand hover:underline"
              >
                {copied ? 'Copied' : 'Copy JSON'}
              </button>
              <button type="button" onClick={download} className="text-brand hover:underline">
                Download report
              </button>
            </div>
          </div>
          <table className="w-full table-fixed text-left text-xs">
            <thead>
              <tr className="border-b border-surface-line bg-surface-soft/60 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                <th className="w-44 px-3.5 py-2 font-semibold">Field</th>
                <th className="px-2 py-2 font-semibold">Value</th>
                <th className="w-20 px-2 py-2 text-right font-semibold">Confidence</th>
                <th className="w-16 px-2 py-2 font-semibold">Page</th>
                <th className="w-28 px-3.5 py-2 text-right font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {run.configSnapshot.extractionSchema.map((schemaField) => {
                const value = run.fields[schemaField.name];
                const issue = active.find((f) => f.fields.includes(schemaField.name));
                const normalized = value?.normalized;
                // null = missing or placeholder. Older runs have no normalized form, so fall back to the raw value.
                const missing = !value || normalized === null || (normalized === undefined && !hasRawValue(value.value));
                const canonical =
                  normalized !== undefined && normalized !== null && displayValue(normalized) !== displayValue(value?.value)
                    ? displayValue(normalized)
                    : undefined;
                const page = value?.evidenceIds.map((id) => evidenceById.get(id)?.location.pageNumber).find(Boolean);
                return (
                  <tr key={schemaField.name} className="border-b border-surface-line last:border-0">
                    <td className="w-44 px-3.5 py-1.5 align-top">
                      <span className="font-medium text-ink-strong">{schemaField.name}</span>
                      {schemaField.description && schemaField.description !== schemaField.name ? (
                        <span className="block text-[11px] text-ink-faint">{schemaField.description}</span>
                      ) : null}
                    </td>
                    <td className="px-2 py-1.5 align-top text-ink">
                      {missing ? (
                        <span className="text-ink-faint">Not found</span>
                      ) : (
                        <>
                          <span>{displayValue(value?.value)}</span>
                          {canonical ? (
                            <span className="ml-1.5 text-xs text-brand" title="Value the checks used after normalizing">
                              → {canonical}
                            </span>
                          ) : null}
                        </>
                      )}
                    </td>
                    <td className="w-20 px-2 py-1.5 align-top text-right">
                      {typeof value?.confidence === 'number' ? (
                        <span
                          title="AI extraction confidence"
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            value.confidence >= 0.8
                              ? 'bg-notion-green-bg text-notion-green-fg'
                              : value.confidence >= 0.6
                                ? 'bg-notion-yellow-bg text-[#89632a]'
                                : 'bg-notion-red-bg text-notion-red-fg'
                          }`}
                        >
                          {Math.round(value.confidence * 100)}%
                        </span>
                      ) : null}
                    </td>
                    <td className="w-16 px-2 py-1.5 align-top text-xs text-ink-faint">{page ? `p.${page}` : ''}</td>
                    <td className="w-28 px-3.5 py-1.5 text-right align-top">
                      {issue ? (
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${SEVERITY_TONE[issue.severity]}`}>{capitalize(issue.severity)} issue</span>
                      ) : missing ? (
                        <span className="text-xs text-ink-faint">—</span>
                      ) : (
                        <span className="text-xs font-medium text-notion-green-fg">✓ Valid</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : null}

      {active.length ? (
        <section className="overflow-hidden rounded-xl border border-surface-line bg-white shadow-card">
          <button
            type="button"
            onClick={() => setExceptionsOpen((v) => !v)}
            aria-expanded={exceptionsOpen}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-soft/70"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-ink-strong">Exceptions to review</span>
                <span className="rounded-full bg-notion-red-bg px-2 py-0.5 text-[11px] font-medium text-notion-red-fg">
                  {active.length}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-ink-muted">Click to review, confirm, dismiss, or resolve open findings</p>
            </div>
            <ChevronRightIcon
              className={`h-4 w-4 shrink-0 text-ink-faint transition-transform ${exceptionsOpen ? 'rotate-90 text-brand' : ''}`}
            />
          </button>
          {exceptionsOpen ? (
            <div className="space-y-2 border-t border-surface-line bg-surface-soft/30 p-3.5">
              {active.map((finding) => (
                <ExceptionCard key={`${run.id}-${finding.id}`} finding={finding} evidenceById={evidenceById} onReview={(s) => onReview(finding, s)} />
              ))}
            </div>
          ) : null}
        </section>
      ) : run.findings.length ? null : (
        <p className="rounded-lg bg-surface-sidebar px-3 py-2 text-xs text-ink-muted">No exceptions. Every check passed or was not applicable.</p>
      )}

      {closed.length ? (
        <details className="rounded-lg border border-surface-line px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-ink-muted">Closed exceptions ({closed.length})</summary>
          <div className="mt-2 space-y-2">
            {closed.map((finding) => (
              <ExceptionCard key={`${run.id}-${finding.id}`} finding={finding} evidenceById={evidenceById} onReview={(s) => onReview(finding, s)} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function ExceptionCard({
  finding,
  evidenceById,
  onReview,
}: {
  finding: AuditFinding;
  evidenceById: Map<string, EvidenceRef>;
  onReview: (status: AuditReviewStatus) => void;
}) {
  const [showSource, setShowSource] = useState(false);
  const status = finding.review.status;

  return (
    <article className="rounded-lg border border-surface-line bg-white p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase ${SEVERITY_TONE[finding.severity]}`}>{finding.severity}</span>
        {finding.source === 'ai' ? (
          <span className="rounded bg-notion-purple-bg px-1.5 py-0.5 text-[11px] font-medium text-notion-purple-fg" title="Suggested by AI. Verify before acting.">
            AI
          </span>
        ) : null}
        <p className="text-xs font-semibold text-ink-strong">{finding.title}</p>
      </div>
      <p className="mt-1 text-xs leading-5 text-ink">{finding.explanation}</p>

      {finding.evidenceIds.length ? (
        <button type="button" onClick={() => setShowSource((v) => !v)} className="mt-1 text-xs text-brand hover:underline">
          {showSource ? 'Hide evidence' : `Show evidence (${finding.evidenceIds.length})`}
        </button>
      ) : null}
      {showSource ? (
        <ul className="mt-1 space-y-1">
          {finding.evidenceIds.map((id) => {
            const evidence = evidenceById.get(id);
            return (
              <li key={id} className="rounded bg-surface-sidebar px-2 py-1 text-xs text-ink">
                {evidence?.location.pageNumber ? <span className="mr-1 text-ink-faint">p.{evidence.location.pageNumber}</span> : null}
                {evidence?.text ? evidence.text.slice(0, 220) : id}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="mt-2 flex items-center gap-1.5">
        {status === 'open' ? (
          <>
            {(
              [
                ['confirmed', 'Confirm'],
                ['dismissed', 'Dismiss'],
                ['resolved', 'Resolve'],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                type="button"
                onClick={() => onReview(s)}
                className="rounded border border-surface-line px-2 py-0.5 text-xs text-ink-strong hover:bg-surface-hover"
              >
                {label}
              </button>
            ))}
          </>
        ) : (
          <>
            <span className="text-xs font-medium text-ink-muted">{REVIEWED_LABEL[status]}</span>
            {status === 'confirmed' ? (
              <button type="button" onClick={() => onReview('resolved')} className="text-xs text-brand hover:underline">
                Mark resolved
              </button>
            ) : null}
            <button type="button" onClick={() => onReview('open')} className="text-xs text-brand hover:underline">
              Reopen
            </button>
          </>
        )}
      </div>
    </article>
  );
}
