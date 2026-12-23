import { useEffect, useState, type ReactNode } from 'react';
import { apiPath, publicApiBase } from '../api';
import type { HealthState } from '../lib/useApiHealth';
import { CodeBlock } from './CodeBlock';
import { Header } from './Header';
import { ArrowRightIcon } from './icons';

const DOCS_API = publicApiBase();

const NAV = [
  { id: 'quickstart', label: 'Quickstart & Auth' },
  { id: 'rest-api', label: 'REST API' },
  { id: 'sdk', label: 'TypeScript SDK' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'mcp', label: 'MCP Server' },
] as const;

const MCP_READ_TOOLS = [
  { name: 'whoami', desc: 'Inspect the active API key and its scopes.' },
  { name: 'list_documents', desc: 'List uploaded documents with status and metadata.' },
  { name: 'get_document', desc: 'Fetch a single document record by ID.' },
  { name: 'get_document_result', desc: 'Fetch extracted pages, tables, layout, and evidence spans.' },
  { name: 'list_agent_workflows', desc: 'List available preset agent workflows.' },
  { name: 'get_agent_run', desc: 'Inspect an agent run, its step statuses, and tool traces.' },
];

const MCP_WRITE_TOOLS = [
  { name: 'upload_document', desc: 'Upload a base64-encoded PDF, DOCX, or image.' },
  { name: 'classify_document', desc: 'Classify a document with evidence-backed labels.' },
  { name: 'summarize_document', desc: 'Generate a grounded summary of a document.' },
  { name: 'ask_document', desc: 'Ask a question and get an answer cited to evidence IDs.' },
  { name: 'run_audit', desc: 'Run a configured audit against a document.' },
  { name: 'start_agent_workflow', desc: 'Start a multi-step agent workflow on a document.' },
  { name: 'approve_agent_run', desc: 'Approve or reject a run paused at a human checkpoint.' },
];

const WEBHOOK_EVENTS = [
  { event: 'document.processed', desc: 'Document finished the 8-stage extraction pipeline.' },
  { event: 'document.failed', desc: 'Document processing failed after retries.' },
  { event: 'audit.completed', desc: 'An audit run finished with pass, warn, or fail.' },
  { event: 'agent.run.waiting_approval', desc: 'An agent workflow paused at a human checkpoint.' },
  { event: 'agent.run.completed', desc: 'An agent workflow completed all steps.' },
  { event: 'agent.run.failed', desc: 'An agent workflow failed.' },
  { event: 'webhook.test', desc: 'Sent when you trigger a test delivery from the console or API.' },
];

export function DeveloperDocs({ health }: { health: HealthState }) {
  const [activeId, setActiveId] = useState<string>(() => {
    const hash = window.location.hash.slice(1);
    return NAV.some((item) => item.id === hash) ? hash : NAV[0].id;
  });

  useEffect(() => {
    const updateActive = () => {
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24;
      if (atBottom) {
        setActiveId(NAV[NAV.length - 1].id);
        return;
      }
      let current: string = NAV[0].id;
      for (const item of NAV) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= 140) {
          current = item.id;
        }
      }
      setActiveId(current);
    };

    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    window.addEventListener('resize', updateActive, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateActive);
      window.removeEventListener('resize', updateActive);
    };
  }, []);

  return (
    <div className="min-h-screen bg-white font-sans text-ink">
      <Header health={health} />

      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-10 lg:grid-cols-[210px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav className="sticky top-24 space-y-1">
            <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Guides</p>
            {NAV.map((item) => {
              const active = activeId === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  aria-current={active ? 'location' : undefined}
                  onClick={() => setActiveId(item.id)}
                  className={`block rounded-lg px-3 py-1.5 text-sm transition ${
                    active
                      ? 'bg-surface-hover font-semibold text-ink-strong'
                      : 'text-ink-muted hover:bg-surface-hover hover:text-ink-strong'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <div className="pt-4">
              <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Reference</p>
              <a
                href="/developer"
                className="block rounded-lg px-3 py-1.5 text-sm text-ink-muted transition hover:bg-surface-hover hover:text-ink-strong"
              >
                API Keys &amp; Webhooks
              </a>
              <a
                href={apiPath('/docs')}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg px-3 py-1.5 text-sm text-ink-muted transition hover:bg-surface-hover hover:text-ink-strong"
              >
                Swagger UI ↗
              </a>
              <a
                href={apiPath('/openapi.json')}
                target="_blank"
                rel="noreferrer"
                className="block rounded-lg px-3 py-1.5 text-sm text-ink-muted transition hover:bg-surface-hover hover:text-ink-strong"
              >
                OpenAPI JSON ↗
              </a>
            </div>
          </nav>
        </aside>

        <main className="min-w-0 space-y-16 pb-20">
          {/* Intro */}
          <div>
            <span className="inline-flex rounded-full bg-notion-green-bg px-3 py-1 text-xs font-semibold text-notion-green-fg">
              Developer Guide
            </span>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-ink-strong md:text-4xl">
              Build with Document Intelligence
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-muted">
              Practical guides for calling the REST API, using the typed TypeScript SDK, verifying signed webhooks, and connecting
              AI assistants through the MCP server.
            </p>
            <div className="mt-5 flex flex-wrap gap-2 lg:hidden">
              {NAV.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="rounded-full border border-surface-line px-3 py-1 text-xs font-medium text-ink"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>

          {/* 1. Quickstart & Auth */}
          <DocSection id="quickstart" title="1. Quickstart & Authentication" subtitle="Create an API key and authenticate every request.">
            <p className="text-sm leading-6 text-ink">
              Create an account (or sign in) in the <a href="/developer" className="font-medium text-brand underline underline-offset-2">Developer Console</a>,
              then create a scoped API key (<code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">dik_live_…</code>).
              Plaintext keys are shown once at creation time.
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              <InfoCard title="read" body="Allows GET and HEAD requests across documents, jobs, audits, and agent runs." />
              <InfoCard title="write" body="Allows uploads, AI operations, audit runs, agent starts, approvals, and webhooks." />
              <InfoCard title="admin" body="Allows key management, usage queries, and implies read + write." />
            </div>

            <CodeBlock
              label="Authentication headers"
              code={`# Option A: Bearer token (recommended)
curl -H "Authorization: Bearer dik_live_your_key" \\
  ${DOCS_API}/me

# Option B: X-API-Key header
curl -H "X-API-Key: dik_live_your_key" \\
  ${DOCS_API}/me`}
            />

            <p className="text-xs leading-5 text-ink-muted">
              Rate limiting is <strong>120 requests/minute</strong> per API key, user, or client IP. Exceeding it returns{' '}
              <code>429 Too Many Requests</code> with a <code>Retry-After</code> header.
            </p>
          </DocSection>

          {/* 2. REST API */}
          <DocSection id="rest-api" title="2. REST API" subtitle="All endpoints live under /api/v1 and return a consistent JSON envelope.">
            <CodeBlock
              label="Upload, fetch extracted JSON, ask AI, and start an agent run"
              code={`# 1. Upload a PDF, DOCX, or image (returns 201 with document id)
curl -X POST ${DOCS_API}/documents \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -F "file=@invoice.pdf"

# 2. Fetch the normalized document (pages, tables, layout, evidence)
curl ${DOCS_API}/documents/doc_3f1c/result \\
  -H "Authorization: Bearer $DI_API_KEY"

# 3. Ask a question grounded to evidence IDs
curl -X POST ${DOCS_API}/ai/documents/doc_3f1c/qa \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"question": "What is the total amount due and payment deadline?"}'

# 4. Run a multi-step agent workflow
curl -X POST ${DOCS_API}/agents/runs \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"documentId": "doc_3f1c", "workflowId": "full-document-audit"}'

# 5. Approve a run paused at a human checkpoint
curl -X POST ${DOCS_API}/agents/runs/agrun_7c2e/approve \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"approved": true, "reviewer": "ops@company.com"}'`}
            />

            <div className="overflow-hidden rounded-xl border border-surface-line">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-surface-line bg-surface-soft text-ink-faint">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Resource</th>
                    <th className="px-4 py-2.5 font-semibold">Key endpoints</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-line">
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">Documents &amp; Jobs</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      POST /documents · GET /documents/:id/result · POST /documents/:id/reprocess · GET /jobs/:id
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">AI Engine</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      POST /ai/documents/:id/classify · extract · summarize · qa · analyze · POST /ai/compare
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">Audit Engine</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      GET /audit/templates · POST /audit/configs · POST /audit/runs · PATCH /audit/runs/:id/findings/:findingId
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">Agent Workflows</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      GET /agents/workflows · POST /agents/runs · GET /agents/runs/:id · POST /agents/runs/:id/approve
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">Developer &amp; Webhooks</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      GET /me · /developer/keys · /developer/usage · /webhooks · POST /webhooks/:id/test
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <CodeBlock
              label="Response & error envelope"
              code={`// Success
{ "success": true, "data": { ... } }

// Error
{ "success": false, "error": { "code": "INSUFFICIENT_SCOPE", "message": "..." } }`}
            />
          </DocSection>

          {/* 3. TypeScript SDK */}
          <DocSection id="sdk" title="3. TypeScript SDK" subtitle="Typed client in packages/sdk (document-intelligence-sdk) with automatic retries and polling helpers.">
            <CodeBlock
              label="End-to-end document review with the SDK"
              code={`import { readFile } from 'node:fs/promises';
import { DocumentIntelligenceClient, DocumentIntelligenceError } from 'document-intelligence-sdk';

const di = new DocumentIntelligenceClient({
  baseUrl: '${DOCS_API}',
  apiKey: process.env.DI_API_KEY,
  maxRetries: 2,      // retries GET on 5xx/network and all methods on 429
  timeoutMs: 60_000,
});

// 1. Upload and wait for the 8-stage pipeline
const bytes = await readFile('./invoice.pdf');
const doc = await di.documents.upload(bytes, 'invoice.pdf', 'application/pdf');
await di.documents.waitForDocument(doc.id);

// 2. Inspect structured output or ask a question
const result = await di.documents.result(doc.id);
const answer = await di.ai.qa(doc.id, { question: 'Who is the vendor?' });

// 3. Start an agent workflow and wait until completed or waiting_approval
const run = await di.agents.start({
  documentId: doc.id,
  workflowId: 'full-document-audit',
});
const latest = await di.agents.waitForRun(run.id);

if (latest.status === 'waiting_approval') {
  await di.agents.approve(latest.id, { approved: true, reviewer: 'ci-bot' });
}`}
            />

            <CodeBlock
              label="Typed error handling"
              code={`try {
  await di.documents.get('doc_missing');
} catch (err) {
  if (err instanceof DocumentIntelligenceError) {
    console.error(err.status, err.code, err.message, { retryable: err.retryable });
  }
}`}
            />
          </DocSection>

          {/* 4. Webhooks */}
          <DocSection id="webhooks" title="4. Webhooks" subtitle="Receive signed HTTPS events when documents, audits, or agent runs change state.">
            <p className="text-sm leading-6 text-ink">
              Register an endpoint in the <a href="/developer" className="font-medium text-brand underline underline-offset-2">Developer Console</a>{' '}
              or via <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">POST /api/v1/webhooks</code>. Each delivery
              includes <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">DI-Signature</code>,{' '}
              <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">DI-Event</code>,{' '}
              <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">DI-Event-Id</code>, and{' '}
              <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">DI-Delivery-Id</code>. Failed deliveries retry up to 5
              times with exponential backoff.
            </p>

            <div className="overflow-hidden rounded-xl border border-surface-line">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-surface-line bg-surface-soft text-ink-faint">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Event</th>
                    <th className="px-4 py-2.5 font-semibold">When it fires</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-line">
                  {WEBHOOK_EVENTS.map((row) => (
                    <tr key={row.event}>
                      <td className="px-4 py-2 font-mono font-medium text-ink-strong">{row.event}</td>
                      <td className="px-4 py-2 text-ink-muted">{row.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <CodeBlock
              label="Verify DI-Signature in Express (use the raw request body)"
              code={`import express from 'express';
import { verifyWebhookSignature } from 'document-intelligence-sdk';

const app = express();

app.post('/webhooks/di', express.raw({ type: 'application/json' }), (req, res) => {
  const rawBody = req.body.toString('utf8');
  const check = verifyWebhookSignature(
    process.env.DI_WEBHOOK_SECRET!,
    rawBody,
    req.header('di-signature'),
  );

  if (!check.valid) {
    return res.status(401).json({ error: check.reason });
  }

  const event = JSON.parse(rawBody);
  console.log('Verified event:', event.type, event.data);
  res.sendStatus(200);
});`}
            />
          </DocSection>

          {/* 5. MCP Server */}
          <DocSection id="mcp" title="5. MCP Server" subtitle="Connect Cursor, Claude Desktop, or any MCP client to Document Intelligence over stdio.">
            <p className="text-sm leading-6 text-ink">
              The hosted MCP endpoint is{' '}
              <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">{DOCS_API}/mcp</code>. Add it to Cursor or any
              MCP client that supports remote servers, with your API key. Nothing to install.
            </p>

            <CodeBlock
              label="Cursor MCP configuration (hosted)"
              code={`{
  "mcpServers": {
    "document-intelligence": {
      "url": "${DOCS_API}/mcp",
      "headers": { "Authorization": "Bearer dik_live_your_key" }
    }
  }
}`}
            />

            <p className="text-xs leading-5 text-ink-muted">
              Tools follow your key&apos;s scopes: a key without the <code>write</code> scope only gets read tools. Append{' '}
              <code>?readOnly=true</code> to restrict a read-write key further; the parameter can never grant extra access.
            </p>

            <p className="text-sm leading-6 text-ink">
              To run the server locally over stdio instead, build it with{' '}
              <code className="rounded bg-surface-sidebar px-1.5 py-0.5 text-xs">npm run build -w mcp-server</code> and point your
              client at the built file.
            </p>

            <CodeBlock
              label="Local stdio configuration"
              code={`{
  "mcpServers": {
    "document-intelligence": {
      "command": "node",
      "args": ["/absolute/path/to/document intelligence/apps/mcp-server/dist/index.js"],
      "env": {
        "DI_API_URL": "${DOCS_API}",
        "DI_API_KEY": "dik_live_your_key",
        "DI_MCP_READ_ONLY": "false"
      }
    }
  }
}`}
            />

            <p className="text-xs leading-5 text-ink-muted">
              A read-only key always runs in read-only mode. Set <code>DI_MCP_READ_ONLY=&quot;true&quot;</code> to also hide the 7 write
              tools for a read-write key. The API still checks the key&apos;s scopes on every call.
            </p>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-surface-line p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-notion-blue-fg">Read tools ({MCP_READ_TOOLS.length})</p>
                <ul className="mt-3 space-y-2.5">
                  {MCP_READ_TOOLS.map((t) => (
                    <li key={t.name} className="text-xs">
                      <code className="font-mono font-semibold text-ink-strong">{t.name}</code>
                      <p className="mt-0.5 text-ink-muted">{t.desc}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-surface-line p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-notion-purple-fg">Write tools ({MCP_WRITE_TOOLS.length})</p>
                <ul className="mt-3 space-y-2.5">
                  {MCP_WRITE_TOOLS.map((t) => (
                    <li key={t.name} className="text-xs">
                      <code className="font-mono font-semibold text-ink-strong">{t.name}</code>
                      <p className="mt-0.5 text-ink-muted">{t.desc}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-surface-line bg-surface-soft p-5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-strong">Ready to create your first key?</p>
                <p className="mt-0.5 text-xs text-ink-muted">Generate a scoped API key and register webhooks in the Developer Console.</p>
              </div>
              <a
                href="/developer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-ink-strong px-4 py-2 text-xs font-semibold text-white transition hover:bg-ink"
              >
                Open Developer Console
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </a>
            </div>
          </DocSection>
        </main>
      </div>
    </div>
  );
}

function DocSection({ id, title, subtitle, children }: { id: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4 border-t border-surface-line pt-10 first:border-t-0 first:pt-0">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-ink-strong">{title}</h2>
        <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>
      </div>
      {children}
    </section>
  );
}

function InfoCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-surface-line bg-surface-soft/60 p-4">
      <code className="rounded bg-notion-blue-bg px-2 py-0.5 font-mono text-xs font-semibold text-notion-blue-fg">{title}</code>
      <p className="mt-2 text-xs leading-5 text-ink-muted">{body}</p>
    </div>
  );
}