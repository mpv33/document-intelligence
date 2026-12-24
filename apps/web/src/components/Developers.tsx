import { useState, type ReactNode } from 'react';
import { publicApiBase } from '../api';
import { ArrowRightIcon, BracesIcon, LinkIcon, ScanIcon, SearchIcon } from './icons';
import { GradientText, SectionHeading } from './Section';

const DOCS_API = publicApiBase();

const PILLARS: Array<{ title: string; body: string; icon: ReactNode; tone: string }> = [
  {
    title: 'Scoped API keys',
    body: 'Read, write, and admin scopes with rotation, rate limits, and usage metering.',
    icon: <SearchIcon className="h-4 w-4" />,
    tone: 'bg-notion-blue-fg',
  },
  {
    title: 'Signed webhooks',
    body: 'HMAC-signed events with retries and a delivery log for every endpoint.',
    icon: <LinkIcon className="h-4 w-4" />,
    tone: 'bg-notion-green-fg',
  },
  {
    title: 'TypeScript SDK',
    body: 'A typed client with retries, typed errors, and helpers that wait for results.',
    icon: <BracesIcon className="h-4 w-4" />,
    tone: 'bg-notion-orange-fg',
  },
  {
    title: 'MCP server',
    body: '7 tools so AI assistants can upload, read, extract fields, and run audits.',
    icon: <ScanIcon className="h-4 w-4" />,
    tone: 'bg-notion-purple-fg',
  },
];

const K = ({ children }: { children: ReactNode }) => <span className="text-[#7cc4fa]">{children}</span>;
const S = ({ children }: { children: ReactNode }) => <span className="text-[#f3c87b]">{children}</span>;
const C = ({ children }: { children: ReactNode }) => <span className="text-white/40">{children}</span>;

type SnippetId = 'curl' | 'sdk' | 'mcp' | 'webhook';

const SNIPPETS: Array<{ id: SnippetId; label: string; file: string; code: ReactNode }> = [
  {
    id: 'curl',
    label: 'cURL',
    file: 'terminal',
    code: (
      <>
        <C># Upload a document</C>
        {'\n'}
        <K>curl</K> -H <S>"Authorization: Bearer $DI_API_KEY"</S> \{'\n'}
        {'  '}-F <S>"file=@invoice.pdf"</S> {DOCS_API}/documents{'\n\n'}
        <C># Extract custom fields</C>
        {'\n'}
        <K>curl</K> -X POST {DOCS_API}/documents/doc_3f1c/fields \{'\n'}
        {'  '}-H <S>"Authorization: Bearer $DI_API_KEY"</S> \{'\n'}
        {'  '}-d <S>'{'{'}"prompt":"vendor, total amount and due date"{'}'}'</S>
      </>
    ),
  },
  {
    id: 'sdk',
    label: 'SDK',
    file: 'review.ts',
    code: (
      <>
        <K>import</K> {'{ DocumentIntelligenceClient }'} <K>from</K> <S>'document-intelligence-sdk'</S>;{'\n\n'}
        <K>const</K> di = <K>new</K> DocumentIntelligenceClient({'{'} baseUrl, apiKey {'}'});{'\n\n'}
        <K>const</K> doc = <K>await</K> di.documents.upload(file, <S>'invoice.pdf'</S>);{'\n'}
        <K>await</K> di.documents.waitForDocument(doc.id);{'\n\n'}
        <K>const</K> fields = <K>await</K> di.documents.fields(doc.id, <S>'vendor, total amount and due date'</S>);{'\n'}
        <K>const</K> audit = <K>await</K> di.audits.run(doc.id, {'{'}{'\n'}
        {'  '}instructions: <S>'Line items add up to the total'</S>,{'\n'}
        {'}'});
      </>
    ),
  },
  {
    id: 'mcp',
    label: 'MCP',
    file: 'mcp.json',
    code: (
      <>
        {'{\n  '}
        <S>"mcpServers"</S>: {'{\n    '}
        <S>"document-intelligence"</S>: {'{\n      '}
        <S>"url"</S>: <S>"{DOCS_API}/mcp"</S>,{'\n      '}
        <S>"headers"</S>: {'{ '}
        <S>"Authorization"</S>: <S>"Bearer dik_live_…"</S>
        {' }\n    }\n  }\n}'}
      </>
    ),
  },
  {
    id: 'webhook',
    label: 'Webhooks',
    file: 'webhook.ts',
    code: (
      <>
        <K>import</K> {'{ verifyWebhookSignature }'} <K>from</K> <S>'document-intelligence-sdk'</S>;{'\n\n'}
        <C>{'// DI-Event: document.processed | document.failed | audit.completed'}</C>
        {'\n'}
        <K>const</K> result = verifyWebhookSignature({'\n'}
        {'  '}webhookSecret,{'\n'}
        {'  '}rawBody,{'\n'}
        {'  '}req.headers[<S>'di-signature'</S>],{'\n'}
        );{'\n'}
        <K>if</K> (!result.valid) <K>return</K> res.status(<span className="text-[#f3a56b]">401</span>).end();
      </>
    ),
  },
];

export function Developers() {
  const [active, setActive] = useState<SnippetId>('sdk');
  const snippet = SNIPPETS.find((s) => s.id === active) ?? SNIPPETS[0]!;

  return (
    <section id="developers" className="scroll-mt-16 py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Step 05 · Integrate"
            tone="bg-notion-green-bg text-notion-green-fg"
            title={
              <>
                Plug it into <GradientText>your stack</GradientText>.
              </>
            }
            description="Everything in the workspace is also an API call, with the tools to run it in production."
          />

          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {PILLARS.map((pillar) => (
              <div key={pillar.title} className="flex gap-3">
                <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${pillar.tone}`}>
                  {pillar.icon}
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink-strong">{pillar.title}</p>
                  <p className="mt-0.5 text-sm leading-6 text-ink-muted">{pillar.body}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="/developer"
              className="inline-flex items-center gap-2 rounded-lg bg-ink-strong px-4 py-2 text-sm font-medium text-white transition hover:bg-ink"
            >
              Get an API key
              <ArrowRightIcon className="h-4 w-4" />
            </a>
            <a
              href="/developers"
              className="inline-flex items-center rounded-lg border border-surface-line bg-white px-4 py-2 text-sm font-medium text-ink transition hover:bg-surface-sidebar"
            >
              See real use cases
            </a>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#2383e2] via-[#9065b0] to-[#0f7b6c] p-[2px] shadow-window">
          <div className="overflow-hidden rounded-[14px] bg-[#1f1f1e]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
              <div className="flex gap-1" role="tablist" aria-label="Code examples">
                {SNIPPETS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={s.id === active}
                    onClick={() => setActive(s.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      s.id === active ? 'bg-white/15 text-white' : 'text-white/50 hover:text-white/80'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <span className="hidden font-mono text-[11px] text-white/35 sm:inline">{snippet.file}</span>
            </div>
            <pre className="min-h-[260px] overflow-x-auto p-5 font-mono text-[12.5px] leading-6 text-white/80">{snippet.code}</pre>
          </div>
        </div>
      </div>
    </section>
  );
}
