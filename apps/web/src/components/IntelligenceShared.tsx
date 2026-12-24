import { useEffect, useState } from 'react';
import { createSavedPrompt, deleteSavedPrompt, getDocumentSuggestions, listSavedPrompts } from '../api';
import type { DocumentSuggestions, EvidenceRef, SavedPrompt } from '../types';

const suggestionRequests = new Map<string, Promise<DocumentSuggestions>>();

/** Fetches and caches AI-generated, document-specific placeholders and suggestions. */
export function useDocumentSuggestions(documentId: string): {
  suggestions: DocumentSuggestions | null;
  loading: boolean;
} {
  const [suggestions, setSuggestions] = useState<DocumentSuggestions | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setSuggestions(null);
    setLoading(true);

    let req = suggestionRequests.get(documentId);
    if (!req) {
      req = getDocumentSuggestions(documentId).catch((err) => {
        suggestionRequests.delete(documentId);
        throw err;
      });
      suggestionRequests.set(documentId, req);
    }

    req
      .then((data) => {
        if (!cancelled) {
          setSuggestions(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [documentId]);

  return { suggestions, loading };
}

export const buttonPrimary =
  'rounded-md bg-brand px-3 py-1.5 text-[13px] font-medium text-white shadow-sm transition hover:bg-brand-hover disabled:opacity-60';
export const buttonSecondary =
  'rounded-md border border-surface-line bg-white px-2.5 py-1.5 text-[13px] font-medium text-ink transition hover:bg-surface-sidebar disabled:opacity-60';

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Page chips for evidence IDs; click to show the source excerpts. */
export function EvidenceSources({ ids, evidenceById }: { ids: string[]; evidenceById: Map<string, EvidenceRef> }) {
  const [open, setOpen] = useState(false);
  if (ids.length === 0) return <span className="text-[13px] text-ink-ghost">—</span>;
  const pages = Array.from(new Set(ids.map((id) => evidenceById.get(id)?.location.pageNumber).filter(Boolean)));
  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded bg-notion-blue-bg px-2 py-0.5 text-[12.5px] font-medium text-notion-blue-fg transition hover:brightness-95"
        title="Show extracted evidence excerpt"
      >
        {pages.length ? `p.${pages.join(', ')}` : `${ids.length} source${ids.length > 1 ? 's' : ''}`}
      </button>
      {open ? (
        <div className="mt-1.5 w-80 whitespace-normal rounded-md border border-surface-line bg-white p-3 shadow-window">
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-surface-line pb-1.5">
            <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
              Evidence ({ids.length})
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded px-1.5 py-0.5 text-[12px] font-medium text-ink-muted hover:bg-surface-soft hover:text-ink-strong"
            >
              Close
            </button>
          </div>
          <ul className="max-h-56 space-y-2 overflow-y-auto">
            {ids.map((id) => {
              const evidence = evidenceById.get(id);
              return (
                <li key={id} className="rounded-md border border-surface-line bg-surface-soft p-2.5 text-[13px] leading-relaxed text-ink">
                  <div className="mb-1 flex items-center gap-2 text-[11.5px] text-ink-faint">
                    {evidence?.location.pageNumber ? (
                      <span className="rounded bg-white px-1.5 py-0.5 font-medium text-ink-strong ring-1 ring-surface-line">
                        Page {evidence.location.pageNumber}
                      </span>
                    ) : null}
                    {evidence?.source ? <span className="uppercase">{evidence.source}</span> : null}
                    <span className="ml-auto font-mono text-[11px]">{id}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-ink">
                    {evidence?.text?.trim() || 'No excerpt text stored for this evidence reference.'}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function RunMeta({
  model,
  promptVersion,
  durationMs,
  createdAt,
  contextTrimmed,
}: {
  model: string;
  promptVersion: string;
  durationMs: number;
  createdAt: string;
  contextTrimmed: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-faint">
      <span>{formatTime(createdAt)}</span>
      <span title={promptVersion}>{model}</span>
      <span>{(durationMs / 1000).toFixed(1)}s</span>
      {contextTrimmed ? (
        <span
          className="rounded bg-notion-yellow-bg px-1.5 py-0.5 font-medium text-[#89632a]"
          title="This document is large, so only the parts most relevant to your request were sent to the AI."
        >
          Large document: most relevant parts used
        </span>
      ) : null}
    </div>
  );
}

/** Saved prompts for the organization: pick one to fill the editor, save the current text, or delete. */
export function SavedPrompts({
  kind,
  text,
  onPick,
}: {
  kind: SavedPrompt['kind'];
  text: string;
  onPick: (text: string) => void;
}) {
  const [prompts, setPrompts] = useState<SavedPrompt[]>([]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSavedPrompts(kind)
      .then((items) => {
        if (!cancelled) setPrompts(items);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [kind]);

  async function save() {
    if (!name.trim() || !text.trim()) return;
    try {
      const saved = await createSavedPrompt({ kind, name: name.trim(), text: text.trim() });
      setPrompts((items) => [saved, ...items]);
      setNaming(false);
      setName('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    }
  }

  async function remove(id: string) {
    try {
      await deleteSavedPrompt(id);
      setPrompts((items) => items.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete.');
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {prompts.map((prompt) => (
        <span key={prompt.id} className="group inline-flex items-center rounded-full border border-surface-line bg-white text-[13px] text-ink">
          <button type="button" onClick={() => onPick(prompt.text)} className="max-w-[180px] truncate py-0.5 pl-2.5 pr-1 hover:text-brand" title={prompt.text}>
            {prompt.name}
          </button>
          <button
            type="button"
            onClick={() => void remove(prompt.id)}
            className="pr-2 text-ink-ghost opacity-0 transition hover:text-notion-red-fg group-hover:opacity-100"
            aria-label={`Delete saved prompt ${prompt.name}`}
          >
            ×
          </button>
        </span>
      ))}
      {naming ? (
        <span className="inline-flex items-center gap-1">
          <input
            autoFocus
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save();
              if (e.key === 'Escape') setNaming(false);
            }}
            placeholder="Name"
            className="w-32 rounded-md border border-surface-line px-2 py-0.5 text-[13px] outline-none focus:border-brand"
          />
          <button type="button" onClick={() => void save()} className="text-[13px] font-medium text-brand hover:underline">
            Save
          </button>
          <button type="button" onClick={() => setNaming(false)} className="text-[13px] text-ink-faint hover:underline">
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          disabled={!text.trim()}
          onClick={() => setNaming(true)}
          className="text-[13px] text-ink-muted hover:text-brand disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Save {kind === 'fields' ? 'prompt' : 'instructions'}
        </button>
      )}
      {error ? <span className="text-[13px] text-notion-red-fg">{error}</span> : null}
    </div>
  );
}
