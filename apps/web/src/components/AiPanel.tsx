import { useEffect, useMemo, useRef, useState } from 'react';
import { aiAnalyze, aiClassify, aiCompare, aiExtract, aiQa, aiSummarize } from '../api';
import type {
  AiExecutionMetadata,
  AiOperation,
  AiResult,
  AiStatement,
  DocumentRecord,
  EvidenceRef,
  ExtractionFieldSchema,
  NormalizedDocument,
} from '../types';
import { SpinnerIcon } from './icons';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  operation?: AiOperation;
  data?: unknown;
  execution?: AiExecutionMetadata;
  error?: string;
}

type EvidenceLookup = Map<string, EvidenceRef>;

interface StarterQuestion {
  label: string;
  op: 'qa' | 'summarize' | 'classify' | 'analyze';
}

const MAX_STARTERS = 5;
const MAX_SECTION_STARTERS = 4;

function toTitleCase(text: string): string {
  if (text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/(^|[\s&/-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

function sectionQuestion(section: string): string {
  const key = section.toLowerCase();
  if (/summary|profile|about|overview|introduction|abstract|objective/.test(key)) return `Summarize the ${section} section`;
  if (/skill|competenc|technolog|tool/.test(key)) return `What ${section.toLowerCase()} are listed?`;
  if (/experience|employment|work history|career/.test(key)) return `Walk me through the ${section} section`;
  if (/project/.test(key)) return `What ${section.toLowerCase()} are described?`;
  if (/education|certification|qualification|degree/.test(key)) return `What ${section.toLowerCase()} details are listed?`;
  if (/conclusion|recommendation|finding|result/.test(key)) return `What are the ${section.toLowerCase()}?`;
  return `What does the ${section} section say?`;
}

function buildStarterQuestions(result: NormalizedDocument): StarterQuestion[] {
  const starters: StarterQuestion[] = [];
  const seen = new Set<string>();
  const blocks = result.pages.flatMap((page) => page.blocks);

  // The first block on the first page is usually the document title (e.g. a name), not a section.
  const titleBlockId = blocks[0]?.type === 'heading' ? blocks[0].id : undefined;

  const sections = blocks
    .filter((block) => block.type === 'heading' && block.id !== titleBlockId)
    .map((block) => toTitleCase(block.text.replace(/\s+/g, ' ').trim()))
    .filter((text) => text.length >= 3 && text.length <= 60);

  for (const section of sections) {
    const key = section.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    starters.push({ label: sectionQuestion(section), op: 'qa' });
    if (starters.length >= MAX_SECTION_STARTERS) break;
  }

  if (result.tables.length > 0) {
    starters.push({
      label:
        result.tables.length === 1
          ? 'Summarize the data in the table'
          : `Summarize the data across the ${result.tables.length} tables`,
      op: 'qa',
    });
  }

  if (result.pages.some((p) => p.ocrApplied)) {
    starters.push({ label: 'What key details were extracted from the scanned pages?', op: 'qa' });
  }

  const fallbacks: StarterQuestion[] = [
    { label: 'Summarize this document', op: 'summarize' },
    { label: 'What are the key takeaways?', op: 'qa' },
    { label: 'Classify this document', op: 'classify' },
    { label: 'Analyze for key findings & risks', op: 'analyze' },
  ];

  for (const fallback of fallbacks) {
    if (starters.length >= MAX_STARTERS) break;
    starters.push(fallback);
  }

  return starters.slice(0, MAX_STARTERS);
}

const SOURCE_LABEL: Record<string, string> = {
  'embedded-text': 'Text',
  ocr: 'OCR',
  layout: 'Layout',
  table: 'Table',
  metadata: 'Metadata',
};

export function AiPanel({
  documentId,
  otherDocuments,
  result,
}: {
  documentId: string;
  otherDocuments: DocumentRecord[];
  result: NormalizedDocument;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'chat' | 'extract' | 'compare'>('chat');
  const [extractFields, setExtractFields] = useState('title:string, date:date, total:number');
  const [compareId, setCompareId] = useState(otherDocuments[0]?.id ?? '');
  const threadRef = useRef<HTMLDivElement>(null);

  const evidenceById: EvidenceLookup = useMemo(
    () => new Map(result.evidence.map((item) => [item.id, item])),
    [result.evidence],
  );
  const starters = useMemo(() => buildStarterQuestions(result), [result]);

  useEffect(() => {
    setMessages([]);
    setInput('');
    setMode('chat');
  }, [documentId]);

  // Scroll only the chat thread (not the page) when a new message arrives.
  useEffect(() => {
    const thread = threadRef.current;
    if (!thread || messages.length === 0) return;
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'smooth' });
  }, [messages.length, busy]);

  async function send(userText: string, operation: AiOperation, runner: () => Promise<AiResult<unknown>>) {
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}_${Math.random()}`,
      role: 'user',
      text: userText,
      operation,
    };
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);
    try {
      const res = await runner();
      setMessages((prev) => [
        ...prev,
        {
          id: res.execution.executionId,
          role: 'assistant',
          text: '',
          operation,
          data: res.data,
          execution: res.execution,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: '',
          error: err instanceof Error ? err.message : 'AI request failed.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function handleQuickAction(op: 'summarize' | 'classify' | 'analyze', label: string) {
    if (busy) return;
    if (op === 'summarize') void send(label, 'summarize', () => aiSummarize(documentId));
    if (op === 'classify') void send(label, 'classify', () => aiClassify(documentId));
    if (op === 'analyze') void send(label, 'analyze', () => aiAnalyze(documentId));
  }

  function handleSubmit() {
    if (busy) return;
    if (mode === 'extract') {
      const schema: ExtractionFieldSchema[] = extractFields
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .map((entry) => {
          const [name, rawType] = entry.split(':').map((s) => s.trim());
          const type = (['string', 'number', 'boolean', 'date', 'string[]'].includes(rawType ?? '')
            ? rawType
            : 'string') as ExtractionFieldSchema['type'];
          return { name: name || 'field', type };
        });
      if (schema.length === 0) return;
      void send(`Extract fields: ${schema.map((f) => `${f.name} (${f.type})`).join(', ')}`, 'extract', () =>
        aiExtract(documentId, schema),
      );
      setMode('chat');
      return;
    }

    if (mode === 'compare') {
      const targetId = compareId || otherDocuments[0]?.id;
      const targetDoc = otherDocuments.find((d) => d.id === targetId);
      if (!targetId || !targetDoc) return;
      void send(`Compare with ${targetDoc.filename}`, 'compare', () => aiCompare([documentId, targetId]));
      setMode('chat');
      return;
    }

    const question = input.trim();
    if (!question) return;
    setInput('');
    void send(question, 'qa', () => aiQa(documentId, question));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <div ref={threadRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex min-h-full max-w-3xl flex-col">
          {messages.length === 0 ? (
            <div className="my-auto flex flex-col items-center py-8 text-center">
              <h2 className="text-xl font-semibold tracking-tight text-ink-strong">Ask anything about this document</h2>
              <p className="mt-1.5 max-w-md text-sm text-ink-muted">
                Get cited answers, summaries, structured extraction, or risk analysis grounded in the extracted evidence.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {starters.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (starter.op === 'qa') {
                        void send(starter.label, 'qa', () => aiQa(documentId, starter.label));
                      } else {
                        handleQuickAction(starter.op, starter.label);
                      }
                    }}
                    className="rounded-full border border-surface-line bg-surface-soft px-3.5 py-2 text-xs font-medium text-ink transition hover:border-brand/50 hover:bg-brand-soft/40 hover:text-ink-strong"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              {messages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[80%] rounded-2xl rounded-br-md bg-surface-sidebar px-4 py-2.5 text-sm leading-6 text-ink-strong">
                      {msg.text}
                    </div>
                  </div>
                ) : (
                  <AssistantBubble key={msg.id} message={msg} evidenceById={evidenceById} />
                ),
              )}

              {busy ? (
                <div className="flex items-center gap-2 text-sm text-ink-muted">
                  <SpinnerIcon className="h-4 w-4 text-brand" />
                  <span>Thinking…</span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-surface-line/70 bg-white px-4 pb-4 pt-3 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleQuickAction('summarize', 'Summarize this document')}
              className="rounded-full border border-surface-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink-muted transition hover:border-brand/40 hover:bg-white hover:text-ink-strong disabled:opacity-50"
            >
              Summarize
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleQuickAction('classify', 'Classify this document')}
              className="rounded-full border border-surface-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink-muted transition hover:border-brand/40 hover:bg-white hover:text-ink-strong disabled:opacity-50"
            >
              Classify
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleQuickAction('analyze', 'Analyze this document')}
              className="rounded-full border border-surface-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink-muted transition hover:border-brand/40 hover:bg-white hover:text-ink-strong disabled:opacity-50"
            >
              Analyze
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode(mode === 'extract' ? 'chat' : 'extract')}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                mode === 'extract'
                  ? 'bg-brand text-white'
                  : 'border border-surface-line bg-surface-soft text-ink-muted hover:border-brand/40 hover:bg-white hover:text-ink-strong'
              }`}
            >
              Extract
            </button>
            <button
              type="button"
              disabled={busy || otherDocuments.length === 0}
              onClick={() => setMode(mode === 'compare' ? 'chat' : 'compare')}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                mode === 'compare'
                  ? 'bg-brand text-white'
                  : 'border border-surface-line bg-surface-soft text-ink-muted hover:border-brand/40 hover:bg-white hover:text-ink-strong'
              }`}
            >
              Compare
            </button>
            {messages.length > 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setMessages([])}
                className="ml-auto text-[11px] text-ink-faint transition hover:text-ink-strong"
              >
                Clear chat
              </button>
            ) : null}
          </div>

          <div className="flex items-end gap-2 rounded-2xl border border-surface-line bg-white p-2 shadow-card transition focus-within:border-brand">
            {mode === 'extract' ? (
              <input
                type="text"
                value={extractFields}
                onChange={(e) => setExtractFields(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSubmit();
                }}
                placeholder="Fields: vendor:string, total:number, date:date"
                className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-ink-strong outline-none placeholder:text-ink-ghost"
              />
            ) : mode === 'compare' ? (
              <select
                value={compareId}
                onChange={(e) => setCompareId(e.target.value)}
                className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-ink-strong outline-none"
              >
                {otherDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    Compare with: {doc.filename}
                  </option>
                ))}
              </select>
            ) : (
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                placeholder="Message Document Intelligence…"
                className="max-h-36 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-1.5 text-sm leading-6 text-ink-strong outline-none placeholder:text-ink-ghost"
              />
            )}

            <button
              type="button"
              disabled={busy || (mode === 'chat' && !input.trim())}
              onClick={handleSubmit}
              className="shrink-0 rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover disabled:opacity-40"
            >
              {mode === 'extract' ? 'Extract' : mode === 'compare' ? 'Compare' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AssistantBubble({ message, evidenceById }: { message: ChatMessage; evidenceById: EvidenceLookup }) {
  const [showJson, setShowJson] = useState(false);

  if (message.error) {
    return (
      <div className="flex justify-start">
        <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-notion-red-bg px-3.5 py-2.5 text-xs text-notion-red-fg">
          {message.error}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] space-y-2.5 rounded-2xl rounded-bl-sm border border-surface-line bg-white px-3.5 py-2.5 text-xs leading-5 text-ink shadow-sm">
        <FormattedAiData operation={message.operation} data={message.data} evidenceById={evidenceById} />

        {showJson ? (
          <pre className="max-h-52 overflow-auto rounded-lg border border-surface-line bg-white p-2.5 font-mono text-[11px] leading-5 text-ink">
            {JSON.stringify(message.data, null, 2)}
          </pre>
        ) : null}

        {message.execution ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-surface-line/60 pt-1.5 text-[10px] text-ink-faint">
            <span className="font-mono">
              {message.execution.provider} · {message.execution.model}
            </span>
            <span>·</span>
            <span>{message.execution.durationMs} ms</span>
            {message.execution.usage ? (
              <>
                <span>·</span>
                <span>{message.execution.usage.totalTokens} tokens</span>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setShowJson((v) => !v)}
              className="ml-auto font-medium text-brand hover:underline"
            >
              {showJson ? 'Hide JSON' : 'JSON'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function FormattedAiData({
  operation,
  data,
  evidenceById,
}: {
  operation?: AiOperation;
  data: unknown;
  evidenceById: EvidenceLookup;
}) {
  const obj = (data ?? {}) as Record<string, unknown>;

  if (operation === 'qa') {
    const answer = String(obj.answer ?? '');
    const grounded = obj.grounded !== false;
    return (
      <div className="space-y-2">
        <p className="whitespace-pre-wrap text-xs leading-5 text-ink-strong">{answer}</p>
        {!grounded ? (
          <p className="text-[11px] text-[#89632a]">The document does not clearly support this answer.</p>
        ) : null}
        <SourceList ids={(obj.evidenceIds as string[] | undefined) ?? []} evidenceById={evidenceById} />
      </div>
    );
  }

  if (operation === 'summarize') {
    const summary = String(obj.summary ?? '');
    const keyPoints = (obj.keyPoints as AiStatement[] | undefined) ?? [];
    return (
      <div className="space-y-2">
        <p className="text-xs leading-5 text-ink-strong">{summary}</p>
        {keyPoints.length > 0 ? <StatementList items={keyPoints} evidenceById={evidenceById} /> : null}
      </div>
    );
  }

  if (operation === 'classify') {
    const label = String(obj.label ?? '');
    const confidence = typeof obj.confidence === 'number' ? Math.round(obj.confidence * 100) : undefined;
    const reasoning = String(obj.reasoning ?? '');
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-notion-purple-bg px-2 py-0.5 font-semibold text-notion-purple-fg">{label}</span>
          {confidence !== undefined ? <span className="text-[11px] text-ink-muted">{confidence}% confidence</span> : null}
        </div>
        {reasoning ? <p className="text-ink">{reasoning}</p> : null}
        <SourceList ids={(obj.evidenceIds as string[] | undefined) ?? []} evidenceById={evidenceById} />
      </div>
    );
  }

  if (operation === 'extract') {
    const fields = (obj.fields as Record<string, { value: unknown; kind: string; evidenceIds: string[] }>) ?? {};
    const missing = (obj.missingRequired as string[] | undefined) ?? [];
    return (
      <div className="space-y-2">
        <dl className="divide-y divide-surface-line/70 overflow-hidden rounded-lg border border-surface-line bg-white">
          {Object.entries(fields).map(([key, entry]) => (
            <div key={key} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 px-2.5 py-1.5">
              <dt className="truncate font-mono text-[11px] text-ink-muted">{key}</dt>
              <dd className="min-w-0 break-words font-medium text-ink-strong">
                {entry.value === null || entry.value === undefined || entry.value === ''
                  ? <span className="font-normal text-ink-faint">Not found</span>
                  : typeof entry.value === 'object'
                    ? JSON.stringify(entry.value)
                    : String(entry.value)}
              </dd>
            </div>
          ))}
        </dl>
        {missing.length > 0 ? (
          <p className="text-[11px] text-[#89632a]">Missing required: {missing.join(', ')}</p>
        ) : null}
        <SourceList
          ids={Array.from(new Set(Object.values(fields).flatMap((entry) => entry.evidenceIds ?? [])))}
          evidenceById={evidenceById}
        />
      </div>
    );
  }

  if (operation === 'compare') {
    const summary = String(obj.summary ?? '');
    const similarities = (obj.similarities as AiStatement[] | undefined) ?? [];
    const differences = (obj.differences as AiStatement[] | undefined) ?? [];
    return (
      <div className="space-y-3">
        <p className="text-xs leading-5 text-ink-strong">{summary}</p>
        {similarities.length > 0 ? (
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-notion-green-fg">Similarities</p>
            <StatementList items={similarities} evidenceById={evidenceById} />
          </div>
        ) : null}
        {differences.length > 0 ? (
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-notion-orange-fg">Differences</p>
            <StatementList items={differences} evidenceById={evidenceById} />
          </div>
        ) : null}
      </div>
    );
  }

  if (operation === 'analyze') {
    const overview = String(obj.overview ?? '');
    const findings =
      (obj.findings as Array<{ title: string; detail: string; kind: string; severity: string; evidenceIds: string[] }>) ??
      [];
    return (
      <div className="space-y-2">
        <p className="text-xs leading-5 text-ink-strong">{overview}</p>
        <ul className="space-y-2">
          {findings.map((f, idx) => (
            <li key={idx} className="rounded-lg border border-surface-line bg-white px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-ink-strong">{f.title}</span>
                <KindBadge kind={f.kind} />
                <span className="rounded bg-surface-sidebar px-1.5 py-0.5 text-[10px] uppercase text-ink-muted">
                  {f.severity}
                </span>
              </div>
              <p className="mt-1 text-ink">{f.detail}</p>
              <SourceList ids={f.evidenceIds ?? []} evidenceById={evidenceById} />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return <pre className="overflow-auto font-mono text-[11px]">{JSON.stringify(data, null, 2)}</pre>;
}

function StatementList({ items, evidenceById }: { items: AiStatement[]; evidenceById: EvidenceLookup }) {
  return (
    <ul className="space-y-2">
      {items.map((item, idx) => (
        <li key={idx} className="flex gap-2">
          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-ink">{item.text}</span>
              <KindBadge kind={item.kind} />
            </div>
            <SourceList ids={item.evidenceIds ?? []} evidenceById={evidenceById} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function KindBadge({ kind }: { kind: string }) {
  const isFact = kind === 'fact';
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
        isFact ? 'bg-notion-green-bg text-notion-green-fg' : 'bg-notion-blue-bg text-notion-blue-fg'
      }`}
    >
      {isFact ? 'Stated in document' : 'Inferred'}
    </span>
  );
}

/** Compact collapsible list of the document excerpts an answer cites. */
function SourceList({ ids, evidenceById }: { ids: string[]; evidenceById: EvidenceLookup }) {
  const [open, setOpen] = useState(false);
  const sources = ids.map((id) => evidenceById.get(id)).filter((item): item is EvidenceRef => Boolean(item));
  if (sources.length === 0) return null;

  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-faint transition hover:bg-surface-sidebar hover:text-ink"
      >
        <span>{open ? '▾' : '▸'}</span>
        <span>
          {sources.length} {sources.length === 1 ? 'source' : 'sources'}
        </span>
      </button>

      {open ? (
        <ol className="mt-1 space-y-1">
          {sources.map((source, idx) => (
            <li
              key={source.id}
              className="flex items-baseline gap-1.5 rounded border border-surface-line/70 bg-white px-2 py-1 text-[10px] leading-4"
            >
              <span className="shrink-0 font-mono text-[9px] text-ink-faint">{idx + 1}.</span>
              <span className="shrink-0 font-medium text-ink-muted">
                {source.location.pageNumber ? `p.${source.location.pageNumber}` : 'Doc'} ·{' '}
                {SOURCE_LABEL[source.source] ?? source.source}
              </span>
              <span className="min-w-0 flex-1 truncate text-ink">
                {source.text || 'No excerpt.'}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
