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
  { name: 'list_documents', desc: 'List uploaded documents with status and metadata.' },
  { name: 'get_document', desc: 'Fetch a single document record by ID.' },
  { name: 'get_document_result', desc: 'Fetch the full extracted JSON: pages, blocks, tables and evidence IDs.' },
  { name: 'get_audit', desc: 'Fetch an audit run, or the latest runs for a document, with findings and reviews.' },
];

const MCP_WRITE_TOOLS = [
  { name: 'upload_document', desc: 'Upload a base64-encoded PDF, DOCX, or image.' },
  { name: 'extract_fields', desc: 'Extract custom fields from a plain-language prompt, with evidence for each value.' },
  { name: 'run_audit', desc: 'Audit a document against plain-language instructions or a starter template.' },
];

const WEBHOOK_EVENTS = [
  { event: 'document.processed', desc: 'Document finished the 8-stage extraction pipeline.' },
  { event: 'document.failed', desc: 'Document processing failed after retries.' },
  { event: 'audit.completed', desc: 'A rule-based audit run (POST /audit/runs) finished.' },
  { event: 'agent.run.waiting_approval', desc: 'An agent workflow paused for a human approval step.' },
  { event: 'agent.run.completed', desc: 'An agent workflow finished successfully.' },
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
              Practical guides for calling the REST API, getting AI suggestions for each document, extracting fields with
              confidence scores and human approval, running AI audits, verifying signed webhooks, and connecting AI
              assistants through the MCP server.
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
              <InfoCard title="read" body="Allows GET and HEAD requests: documents, results, integrity checks, suggestions, field runs, and audits." />
              <InfoCard title="write" body="Allows uploads, reprocessing, deletes, custom fields, field value reviews, AI audits, finding reviews, and saved prompts." />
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
              label="Upload, read the JSON, get suggestions, extract and review fields, then run an AI audit"
              code={`# 1. Upload a PDF, DOCX, or image (returns 201 with document id)
curl -X POST ${DOCS_API}/documents \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -F "file=@invoice.pdf"

# 2. Full extracted JSON in one call (409 RESULT_NOT_READY with the status while processing)
curl ${DOCS_API}/documents/doc_3f1c/result \\
  -H "Authorization: Bearer $DI_API_KEY"

# 3. AI suggestions for this document: its type plus field and audit prompts
curl ${DOCS_API}/documents/doc_3f1c/suggestions \\
  -H "Authorization: Bearer $DI_API_KEY"

# 4. Custom fields from a plain-language prompt
#    Each value has a confidence from 0 to 1, evidenceIds, or a reason when null
curl -X POST ${DOCS_API}/documents/doc_3f1c/fields \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"prompt": "invoice number, vendor, total amount and due date"}'

# 5. Human approval: approve, edit, or reject a value (e.g. confidence < 0.85)
curl -X PATCH ${DOCS_API}/documents/doc_3f1c/fields/fld_8a21/values/dueDate \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status": "edited", "editedValue": "2027-01-15", "note": "Checked against page 1"}'

# 6. AI audit from plain-language instructions (or {"templateId": "invoice"})
curl -X POST ${DOCS_API}/documents/doc_3f1c/audits \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"instructions": "Total must equal subtotal plus tax. Due date must be after the invoice date."}'

# 7. Accept or dismiss a finding; the outcome is recalculated
curl -X PATCH ${DOCS_API}/audits/aud_7c2e/findings/fnd_1 \\
  -H "Authorization: Bearer $DI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"status": "dismissed", "note": "Shipping is included in the total"}'`}
            />

            <CodeBlock
              label="Field run value with confidence and review"
              code={`"values": {
  "totalAmount": { "value": 4820, "confidence": 0.96, "evidenceIds": ["ev_91ad"] },
  "dueDate": {
    "value": "2027-01-12",
    "confidence": 0.72,
    "evidenceIds": ["ev_14"],
    "review": { "status": "edited", "editedValue": "2027-01-15", "reviewedAt": "2026-12-24T11:02:00Z" }
  },
  "poNumber": { "value": null, "evidenceIds": [], "reason": "Not in the document" }
}`}
            />

            <p className="text-xs leading-5 text-ink-muted">
              The workspace flags a value for human approval when its confidence is below <strong>0.85</strong>, the score is
              missing, or the value is <code>null</code>. Your integration can apply the same rule before using a value.
            </p>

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
                      POST /documents · GET /documents/:id/result · GET /documents/:id/file · GET /documents/:id/verify · POST
                      /documents/:id/reprocess · DELETE /documents/:id · GET /jobs/:id
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">Suggestions</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">GET /documents/:id/suggestions</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">Custom fields</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      POST /documents/:id/fields · GET /documents/:id/fields · PATCH /documents/:id/fields/:runId/values/:fieldName ·
                      GET/POST/DELETE /saved-prompts
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-ink-strong">AI audit</td>
                    <td className="px-4 py-2.5 font-mono text-ink-muted">
                      POST /documents/:id/audits · GET /documents/:id/audits · GET /audits/:runId · PATCH
                      /audits/:runId/findings/:findingId · GET /audit-templates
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
              label="Upload, suggestions, custom fields with review, and AI audit with the SDK"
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

// 2. Full extracted JSON, plus an integrity check of the stored original
const result = await di.documents.result(doc.id);
const integrity = await di.documents.verify(doc.id); // { valid: true, sha256: '…' }

// 3. AI suggestions tailored to this document
const hints = await di.documents.suggestions(doc.id);
console.log(hints.documentType, hints.fieldsSuggestions, hints.auditSuggestions);

// 4. Custom fields, then human approval for uncertain values
const run = await di.documents.fields(doc.id, 'invoice number, vendor, total and due date');
console.log(run.values.totalAmount); // { value: 1250, confidence: 0.96, evidenceIds: ['ev_…'] }

for (const [name, v] of Object.entries(run.values)) {
  if (v.value === null || (v.confidence ?? 0) < 0.85) {
    await di.documents.reviewField(doc.id, run.id, name, { status: 'approved', note: 'Checked by AP team' });
  }
}

// 5. AI audit, then review a finding
const audit = await di.audits.run(doc.id, { instructions: hints.auditSuggestions[0] });
const failed = audit.findings.find((f) => f.result === 'failed');
if (failed) {
  await di.audits.review(audit.id, failed.id, { status: 'accepted', note: 'Sent back to vendor' });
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
          <DocSection id="webhooks" title="4. Webhooks" subtitle="Receive signed HTTPS events when documents, rule-based audits, or agent workflows change state.">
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
          <DocSection id="mcp" title="5. MCP Server" subtitle="Connect Cursor, Claude Desktop, or any MCP client through the hosted endpoint or a local stdio server.">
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
              A read-only key always runs in read-only mode. Set <code>DI_MCP_READ_ONLY=&quot;true&quot;</code> to also hide the{' '}
              {MCP_WRITE_TOOLS.length} write tools for a read-write key. The API still checks the key&apos;s scopes on every call.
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