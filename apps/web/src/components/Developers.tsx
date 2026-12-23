import { apiPath } from '../api';
import { ArrowRightIcon } from './icons';
import { SectionHeading } from './Section';

const ENDPOINTS: Array<{ method: string; path: string; tone: string }> = [
  { method: 'POST', path: '/documents', tone: 'bg-notion-green-bg text-notion-green-fg' },
  { method: 'GET', path: '/documents/:id', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
  { method: 'GET', path: '/documents/:id/result', tone: 'bg-notion-blue-bg text-notion-blue-fg' },
  { method: 'POST', path: '/ai/documents/:id/qa', tone: 'bg-notion-green-bg text-notion-green-fg' },
  { method: 'POST', path: '/audit/runs', tone: 'bg-notion-green-bg text-notion-green-fg' },
  { method: 'DELETE', path: '/documents/:id', tone: 'bg-notion-red-bg text-notion-red-fg' },
];

export function Developers() {
  return (
    <section id="developers" className="scroll-mt-14 py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-2">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Developers"
            tone="bg-notion-green-bg text-notion-green-fg"
            title="API first. One call to start."
            description="Everything in the workspace is available over REST."
          />
          <ul className="mt-8 space-y-2">
            {ENDPOINTS.map((endpoint) => (
              <li
                key={`${endpoint.method}-${endpoint.path}`}
                className="flex items-center gap-3 rounded-lg border border-surface-line bg-white px-3 py-2.5"
              >
                <span className={`w-16 shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[11px] font-semibold ${endpoint.tone}`}>
                  {endpoint.method}
                </span>
                <code className="font-mono text-[13px] text-ink-strong">/api/v1{endpoint.path}</code>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={apiPath('/docs')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-ink-strong px-4 py-2 text-xs font-semibold text-white transition hover:bg-ink"
            >
              Open Swagger Docs
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </a>
            <a
              href={apiPath('/openapi.json')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center rounded-lg border border-surface-line bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-surface-sidebar"
            >
              OpenAPI JSON
            </a>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[#2383e2] via-[#9065b0] to-[#d9730d] p-[2px] shadow-window">
          <div className="overflow-hidden rounded-[14px] bg-[#1f1f1e]">
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
              <span className="ml-2 font-mono text-xs text-white/40">terminal</span>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-[12.5px] leading-6 text-white/80">
              <span className="text-white/40"># Upload</span>
              {'\n'}
              <span className="text-[#7cc4fa]">curl</span> -F <span className="text-[#f3c87b]">"file=@invoice.pdf"</span>{' '}
              localhost:3001/api/v1/documents{'\n\n'}
              <span className="text-white/40"># 201 Created</span>
              {'\n{ '}
              <span className="text-[#c9a7f0]">"id"</span>: <span className="text-[#f3c87b]">"doc_3f1c…"</span>,{' '}
              <span className="text-[#c9a7f0]">"status"</span>: <span className="text-[#8fd18b]">"queued"</span>
              {' }\n\n'}
              <span className="text-white/40"># Fetch the result</span>
              {'\n'}
              <span className="text-[#7cc4fa]">curl</span> localhost:3001/api/v1/documents/doc_3f1c…/result
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
