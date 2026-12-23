import { Fragment, useState, type ReactNode } from 'react';
import { publicApiBase } from '../api';
import type { HealthState } from '../lib/useApiHealth';
import { CodeBlock } from './CodeBlock';
import { Footer } from './Footer';
import { Header } from './Header';
import { ArrowRightIcon, BracesIcon, DocumentIcon, LinkIcon, ScanIcon, UploadIcon } from './icons';
import { GradientText, SectionHeading } from './Section';

const DOCS_API = publicApiBase();

/* ------------------------------------------------------------------ data */

type Tone = 'blue' | 'green' | 'orange' | 'purple' | 'red' | 'gray';

const TONE: Record<Tone, { soft: string; solid: string; ring: string }> = {
  blue: { soft: 'bg-notion-blue-bg text-notion-blue-fg', solid: 'bg-notion-blue-fg', ring: 'border-notion-blue-fg/30' },
  green: { soft: 'bg-notion-green-bg text-notion-green-fg', solid: 'bg-notion-green-fg', ring: 'border-notion-green-fg/30' },
  orange: { soft: 'bg-notion-orange-bg text-notion-orange-fg', solid: 'bg-notion-orange-fg', ring: 'border-notion-orange-fg/30' },
  purple: { soft: 'bg-notion-purple-bg text-notion-purple-fg', solid: 'bg-notion-purple-fg', ring: 'border-notion-purple-fg/30' },
  red: { soft: 'bg-notion-red-bg text-notion-red-fg', solid: 'bg-notion-red-fg', ring: 'border-notion-red-fg/30' },
  gray: { soft: 'bg-surface-sidebar text-ink-muted', solid: 'bg-ink-muted', ring: 'border-surface-line' },
};

const CONNECT_OPTIONS: Array<{
  title: string;
  who: string;
  icon: ReactNode;
  tone: Tone;
  bestFor: string;
  example: string;
  href: string;
}> = [
  {
    title: 'REST API & SDK',
    who: 'For your backend',
    icon: <BracesIcon className="h-5 w-5" />,
    tone: 'blue',
    bestFor: 'Uploading files, reading results, and starting audits or agent runs from your own code.',
    example: 'di.documents.upload(file)',
    href: '/docs#sdk',
  },
  {
    title: 'Webhooks',
    who: 'To react automatically',
    icon: <LinkIcon className="h-5 w-5" />,
    tone: 'green',
    bestFor: 'Getting told the moment a document is ready, an audit finishes, or an agent needs approval.',
    example: 'POST → your-app.com/webhooks',
    href: '/docs#webhooks',
  },
  {
    title: 'MCP server',
    who: 'For AI assistants',
    icon: <ScanIcon className="h-5 w-5" />,
    tone: 'purple',
    bestFor: 'Letting Cursor, Claude Desktop, or another assistant search and question your documents.',
    example: '“Which contracts auto-renew?”',
    href: '/docs#mcp',
  },
];

type FlowNode = { label: string; detail: string; tone: Tone; owner: 'you' | 'di' };

type UseCaseId = 'ap' | 'kyc' | 'contracts' | 'backfill';

const USE_CASES: Array<{
  id: UseCaseId;
  tab: string;
  title: string;
  team: string;
  before: string;
  after: string;
  uses: string[];
  flow: FlowNode[];
  outcomes: Array<{ label: string; tone: Tone }>;
  label: string;
  code: string;
}> = [
  {
    id: 'ap',
    tab: 'Invoice automation',
    title: 'Invoices go from inbox to ERP without retyping',
    team: 'Finance operations',
    before: 'Staff retype totals and due dates from every invoice, and mistakes are found weeks later.',
    after: 'Clean invoices post to the ERP automatically. Only the ones with problems reach a person.',
    uses: ['SDK', 'Webhooks', 'Audit'],
    flow: [
      { label: 'Invoice arrives', detail: 'Email attachment', tone: 'gray', owner: 'you' },
      { label: 'Upload', detail: 'SDK sends the PDF', tone: 'blue', owner: 'you' },
      { label: 'Read & extract', detail: 'Vendor, total, due date', tone: 'purple', owner: 'di' },
      { label: 'Audit', detail: 'Totals, dates, duplicates', tone: 'orange', owner: 'di' },
    ],
    outcomes: [
      { label: 'Passed → create payable in ERP', tone: 'green' },
      { label: 'Findings → open review ticket', tone: 'red' },
    ],
    label: 'ap-webhooks.ts',
    code: `import express from 'express';
import { DocumentIntelligenceClient, verifyWebhookSignature } from 'document-intelligence-sdk';

const di = new DocumentIntelligenceClient({ baseUrl: '${DOCS_API}', apiKey: process.env.DI_API_KEY });
const app = express();

app.post('/di/webhooks', express.raw({ type: 'application/json' }), (req, res) => {
  const raw = req.body.toString('utf8');
  const check = verifyWebhookSignature(process.env.DI_WEBHOOK_SECRET!, raw, req.header('di-signature'));
  if (!check.valid) return res.status(401).json({ error: check.reason });

  res.sendStatus(200);            // acknowledge fast, then do the work
  void handle(JSON.parse(raw));
});

async function handle(event: { type: string; data: Record<string, string> }) {
  if (event.type === 'document.processed') {
    const { documentId } = event.data;
    const fields = await di.ai.extract(documentId, {
      schema: [
        { name: 'invoiceNumber', type: 'string', required: true },
        { name: 'vendorName', type: 'string', required: true },
        { name: 'totalAmount', type: 'number', required: true },
        { name: 'dueDate', type: 'date' },
      ],
    });
    await erp.stageDraft(documentId, fields);
    await di.audit.run({ documentId, configId: process.env.AP_AUDIT_CONFIG_ID! });
  }

  if (event.type === 'audit.completed') {
    if (event.data.outcome === 'passed') await erp.createPayable(event.data.documentId);
    else await tickets.open('Invoice needs review', event.data);
  }
}`,
  },
  {
    id: 'kyc',
    tab: 'KYC review',
    title: 'ID checks with a person in the loop',
    team: 'Compliance',
    before: 'Reviewers hunt for names and numbers on each ID and cross-check them by hand.',
    after: 'Agents prepare everything. The reviewer only clicks approve or reject.',
    uses: ['Agents', 'Webhooks', 'SDK'],
    flow: [
      { label: 'Customer uploads ID', detail: 'Passport or licence', tone: 'gray', owner: 'you' },
      { label: 'Start workflow', detail: 'human-reviewed-extraction', tone: 'blue', owner: 'you' },
      { label: 'Agents extract & check', detail: 'Name, number, dates', tone: 'purple', owner: 'di' },
      { label: 'Pause for approval', detail: 'Webhook to your team', tone: 'orange', owner: 'di' },
    ],
    outcomes: [
      { label: 'Approved → account opened', tone: 'green' },
      { label: 'Rejected → ask for a new ID', tone: 'red' },
    ],
    label: 'kyc-onboarding.ts',
    code: `// 1. A customer uploads their ID
const doc = await di.documents.upload(idScan, 'passport.png', 'image/png');
await di.documents.waitForDocument(doc.id);

const run = await di.agents.start({
  documentId: doc.id,
  workflowId: 'human-reviewed-extraction',
  extractionSchema: [
    { name: 'fullName', type: 'string', required: true },
    { name: 'documentNumber', type: 'string', required: true },
    { name: 'dateOfBirth', type: 'date', required: true },
    { name: 'expiryDate', type: 'date', required: true },
  ],
});

// 2. Webhook handler: notify reviewers when the run pauses
if (event.type === 'agent.run.waiting_approval') {
  await slack.post('#kyc-review', \`Review needed: run \${event.data.runId}\`);
}

// 3. Back office "Approve" button
await di.agents.approve(runId, {
  approved: true,
  reviewer: 'compliance@acme.com',
  note: 'Photo and name match the application',
});`,
  },
  {
    id: 'contracts',
    tab: 'Contracts in AI chat',
    title: 'Legal asks an AI assistant, and every answer cites the page',
    team: 'Legal and procurement',
    before: 'Answers from a chatbot can’t be trusted because nobody can see where they came from.',
    after: 'The assistant answers from your contracts and points to the exact page for each claim.',
    uses: ['MCP server', 'AI Q&A'],
    flow: [
      { label: 'Ask in Cursor or Claude', detail: '“What auto-renews?”', tone: 'gray', owner: 'you' },
      { label: 'Assistant calls tools', detail: 'list & ask_document', tone: 'blue', owner: 'you' },
      { label: 'Search the contracts', detail: 'Read-only key', tone: 'purple', owner: 'di' },
      { label: 'Answer with sources', detail: 'Evidence + page', tone: 'orange', owner: 'di' },
    ],
    outcomes: [{ label: 'Reviewer checks the cited page and decides', tone: 'green' }],
    label: 'Assistant transcript',
    code: `You: Which vendor contracts auto-renew, and what notice do we need to give?

→ list_documents   {}
→ ask_document     { "documentId": "doc_8b21",
                     "question": "Does this contract auto-renew? What is the notice period?" }
→ ask_document     { "documentId": "doc_91fa", "question": "..." }

Assistant:
• vendor-msa.pdf auto-renews for 12-month terms unless either party gives
  60 days' written notice [ev_31 · p.4].
• cloud-services.pdf does not auto-renew. It ends on 2027-03-31 [ev_12 · p.2].

# MCP config for the legal team (read-only)
"env": { "DI_API_KEY": "dik_live_…", "DI_MCP_READ_ONLY": "true" }`,
  },
  {
    id: 'backfill',
    tab: 'Archive backfill',
    title: 'Make thousands of old PDFs searchable overnight',
    team: 'Data and platform engineering',
    before: 'A folder of old PDFs nobody can search, and a one-off script that breaks on rate limits.',
    after: 'A script runs unattended, waits out rate limits, and writes a report of anything that failed.',
    uses: ['SDK', 'Rate limits', 'Summaries'],
    flow: [
      { label: 'Archive folder', detail: 'Thousands of PDFs', tone: 'gray', owner: 'you' },
      { label: 'Script uploads each', detail: 'Retries on 429', tone: 'blue', owner: 'you' },
      { label: 'Process & summarize', detail: 'Parties, dates, terms', tone: 'purple', owner: 'di' },
      { label: 'Write report', detail: 'Results + failures', tone: 'orange', owner: 'you' },
    ],
    outcomes: [{ label: 'Searchable archive + rerun list for failures', tone: 'green' }],
    label: 'backfill.ts',
    code: `import { readdir, readFile, writeFile } from 'node:fs/promises';
import { DocumentIntelligenceClient, DocumentIntelligenceError } from 'document-intelligence-sdk';

const di = new DocumentIntelligenceClient({ baseUrl: '${DOCS_API}', apiKey: process.env.DI_API_KEY, maxRetries: 4 });
const files = (await readdir('./archive')).filter((f) => f.endsWith('.pdf'));
const report = [];

for (const name of files) {
  try {
    const doc = await di.documents.upload(await readFile(\`./archive/\${name}\`), name, 'application/pdf');
    const done = await di.documents.waitForDocument(doc.id);
    const summary = await di.ai.summarize(doc.id, { focus: 'parties, obligations, and key dates' });
    report.push({ name, documentId: doc.id, status: done.status, summary });
  } catch (err) {
    const code = err instanceof DocumentIntelligenceError ? err.code : 'UNKNOWN';
    report.push({ name, error: code });
  }
}

await writeFile('./backfill-report.json', JSON.stringify(report, null, 2));`,
  },
];

const QUICKSTART_CODE = `import { DocumentIntelligenceClient } from 'document-intelligence-sdk';

const di = new DocumentIntelligenceClient({
  baseUrl: '${DOCS_API}',
  apiKey: process.env.DI_API_KEY,
});

const doc = await di.documents.upload(bytes, 'invoice.pdf');
await di.documents.waitForDocument(doc.id);
const result = await di.documents.result(doc.id);`;

/* ------------------------------------------------------------------ page */

export function DevelopersPage({ health }: { health: HealthState }) {
  return (
    <div className="min-h-screen bg-white font-sans text-ink">
      <Header health={health} />
      <main>
        <Hero />
        <HowItWorks />
        <WhatYouGet />
        <ConnectOptions />
        <UseCases />
        <StartCta />
      </main>
      <Footer health={health} />
    </div>
  );
}

/* ------------------------------------------------------------------ hero */

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-surface-line">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-10 h-80 w-80 rounded-full bg-[#0f7b6c]/15 blur-3xl" />
        <div className="absolute -right-16 top-10 h-80 w-80 rounded-full bg-[#2383e2]/15 blur-3xl" />
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_25%,transparent_70%)]" />
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <span className="inline-flex rounded-full bg-notion-green-bg px-3 py-1 text-xs font-semibold text-notion-green-fg">
            For developers
          </span>
          <h1 className="mt-5 text-4xl font-bold leading-[1.08] tracking-tight text-ink-strong md:text-[56px]">
            Send a document. <GradientText>Get back decisions.</GradientText>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-ink-muted">
            Your app uploads a file. We read it, pull out the data, check it against your rules, and tell your app
            when it&apos;s done, with the page every answer came from.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="/developer"
              className="inline-flex items-center gap-2 rounded-lg bg-ink-strong px-5 py-2.5 text-[15px] font-medium text-white transition hover:bg-ink"
            >
              Get an API key
              <ArrowRightIcon className="h-4 w-4" />
            </a>
            <a
              href="#how-it-works"
              className="inline-flex items-center rounded-lg border border-surface-line bg-white px-5 py-2.5 text-[15px] font-medium text-ink transition hover:bg-surface-sidebar"
            >
              See how it works
            </a>
          </div>
          <ul className="mt-8 grid max-w-md grid-cols-3 gap-3 text-center">
            {[
              { n: '1', label: 'API call to upload' },
              { n: '8', label: 'processing stages' },
              { n: '1', label: 'webhook when done' },
            ].map((s) => (
              <li key={s.label} className="rounded-xl border border-surface-line bg-white/80 px-3 py-3">
                <p className="text-2xl font-bold text-ink-strong">{s.n}</p>
                <p className="mt-0.5 text-[11px] leading-4 text-ink-muted">{s.label}</p>
              </li>
            ))}
          </ul>
        </div>

        <HeroFlow />
      </div>
    </section>
  );
}

function HeroFlow() {
  const stages = ['Read text & scans', 'Map layout & tables', 'Extract fields', 'Audit against rules'];
  return (
    <div className="rounded-3xl border border-surface-line bg-white/90 p-5 shadow-window backdrop-blur">
      <FlowLane label="Your app" tone="blue">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-notion-blue-bg text-notion-blue-fg">
            <UploadIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-strong">Uploads invoice-4821.pdf</p>
            <p className="truncate font-mono text-[11px] text-ink-muted">POST /api/v1/documents · 202 Accepted</p>
          </div>
        </div>
      </FlowLane>

      <Connector />

      <FlowLane label="Document Intelligence" tone="purple">
        <ol className="grid grid-cols-2 gap-2">
          {stages.map((stage, i) => (
            <li key={stage} className="flex items-center gap-2 rounded-lg bg-surface-soft px-2.5 py-2 text-xs text-ink">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-notion-green-fg text-[10px] font-bold text-white">
                ✓
              </span>
              <span className="truncate">
                <span className="text-ink-faint">{i + 1}.</span> {stage}
              </span>
            </li>
          ))}
        </ol>
      </FlowLane>

      <Connector />

      <FlowLane label="Back to your app" tone="green">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-[12px] font-semibold text-ink-strong">audit.completed</p>
            <p className="mt-0.5 text-xs text-ink-muted">Vendor Acme Ltd · Total $4,820.00 · Due Jan 15</p>
          </div>
          <span className="rounded-full bg-notion-green-bg px-2.5 py-1 text-[11px] font-semibold text-notion-green-fg">
            Passed → pay invoice
          </span>
        </div>
      </FlowLane>
    </div>
  );
}

function FlowLane({ label, tone, children }: { label: string; tone: Tone; children: ReactNode }) {
  return (
    <div className={`rounded-2xl border ${TONE[tone].ring} bg-white p-4`}>
      <p className={`mb-3 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TONE[tone].soft}`}>{label}</p>
      {children}
    </div>
  );
}

function Connector() {
  return (
    <div aria-hidden="true" className="flex justify-center py-1">
      <div className="flex flex-col items-center">
        <span className="h-4 w-px bg-ink-ghost" />
        <span className="-mt-1 text-[10px] leading-none text-ink-ghost">▼</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ how it works */

function HowItWorks() {
  const steps: Array<{ title: string; body: string; code: string; visual: ReactNode }> = [
    {
      title: 'Get an API key',
      body: 'Create one in the Developer console. Pick what it’s allowed to do.',
      code: 'Authorization: Bearer dik_live_…',
      visual: (
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-lg border border-surface-line bg-white px-3 py-2">
            <span className="text-xs font-medium text-ink-strong">invoice-service</span>
            <span className="rounded-full bg-notion-green-bg px-2 py-0.5 text-[10px] font-semibold text-notion-green-fg">Active</span>
          </div>
          <div className="flex gap-1.5">
            {['read', 'write'].map((s) => (
              <span key={s} className="rounded bg-notion-blue-bg px-1.5 py-0.5 font-mono text-[10px] text-notion-blue-fg">{s}</span>
            ))}
            <span className="rounded bg-surface-sidebar px-1.5 py-0.5 font-mono text-[10px] text-ink-faint line-through">admin</span>
          </div>
        </div>
      ),
    },
    {
      title: 'Send a document',
      body: 'Upload a PDF, Word (DOCX), or image file from your code.',
      code: 'di.documents.upload(file)',
      visual: (
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-ink-ghost bg-white px-3 py-3">
          <DocumentIcon className="h-6 w-6 text-notion-red-fg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-ink-strong">invoice-4821.pdf</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-sidebar">
              <div className="h-full w-full rounded-full bg-notion-blue-fg" />
            </div>
          </div>
        </div>
      ),
    },
    {
      title: 'We process it',
      body: 'Text, tables, and fields are pulled out. Your audit rules run on top.',
      code: 'status: "completed"',
      visual: (
        <ul className="space-y-1.5">
          {[
            ['Read & OCR', '0.4s'],
            ['Extract fields', '1.1s'],
            ['Audit rules', '0.3s'],
          ].map(([label, time]) => (
            <li key={label} className="flex items-center gap-2 rounded-md bg-white px-2.5 py-1.5 text-xs">
              <span className="h-2 w-2 rounded-full bg-notion-green-fg" />
              <span className="flex-1 text-ink">{label}</span>
              <span className="font-mono text-[10px] text-ink-faint">{time}</span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      title: 'Your app reacts',
      body: 'A signed webhook tells your server. You pay, file, or flag it.',
      code: 'POST your-app.com/webhooks',
      visual: (
        <div className="rounded-lg border border-surface-line bg-white p-3">
          <p className="font-mono text-[11px] font-semibold text-ink-strong">audit.completed</p>
          <div className="mt-2 flex items-center gap-1.5 text-[10px]">
            <span className="rounded-full bg-notion-green-bg px-2 py-0.5 font-semibold text-notion-green-fg">passed</span>
            <span className="text-ink-faint">→</span>
            <span className="rounded-full bg-surface-sidebar px-2 py-0.5 font-medium text-ink">Create payable</span>
          </div>
        </div>
      ),
    },
  ];

  return (
    <section id="how-it-works" className="scroll-mt-16 py-20">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="How it works"
          tone="bg-notion-blue-bg text-notion-blue-fg"
          title="Four steps from file to action."
          description="This is the whole integration. Everything else is optional."
        />
        <ol className="relative mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <span aria-hidden="true" className="absolute left-[12%] right-[12%] top-5 hidden h-px bg-gradient-to-r from-notion-blue-fg/40 via-notion-purple-fg/40 to-notion-green-fg/40 lg:block" />
          {steps.map((step, i) => (
            <li key={step.title} className="relative flex flex-col">
              <span className="relative z-10 mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-ink-strong text-sm font-bold text-white ring-4 ring-white">
                {i + 1}
              </span>
              <div className="mt-4 flex flex-1 flex-col rounded-2xl border border-surface-line bg-surface-soft p-4">
                <h3 className="text-center text-base font-semibold text-ink-strong">{step.title}</h3>
                <p className="mt-1 text-center text-[13px] leading-5 text-ink-muted">{step.body}</p>
                <div className="mt-4 flex-1">{step.visual}</div>
                <code className="mt-4 block truncate rounded-md bg-ink-strong px-2.5 py-1.5 font-mono text-[11px] text-white/90">{step.code}</code>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ what you get */

function WhatYouGet() {
  const fields: Array<{ name: string; value: string; confidence: number; page: string }> = [
    { name: 'Vendor', value: 'Acme Ltd', confidence: 98, page: 'p.1' },
    { name: 'Invoice #', value: 'INV-4821', confidence: 99, page: 'p.1' },
    { name: 'Total', value: '$4,820.00', confidence: 97, page: 'p.1' },
    { name: 'Due date', value: '2027-01-15', confidence: 92, page: 'p.1' },
  ];
  const checks: Array<{ label: string; ok: boolean }> = [
    { label: 'Line items add up to the total', ok: true },
    { label: 'Due date is after the invoice date', ok: true },
    { label: 'Purchase order number is missing', ok: false },
  ];

  return (
    <section className="bg-surface-soft py-20">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="What you get back"
          tone="bg-notion-orange-bg text-notion-orange-fg"
          title="Structured data, with proof."
          description="Every value points to where it was found, so your app and your reviewers can trust it."
        />

        <div className="mt-12 grid items-stretch gap-4 lg:grid-cols-[minmax(0,0.9fr)_auto_minmax(0,1.1fr)]">
          {/* Mock document */}
          <div className="rounded-2xl border border-surface-line bg-white p-5 shadow-card">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Your file · invoice-4821.pdf</p>
            <div className="mt-4 space-y-3 rounded-xl border border-surface-line bg-[#fdfcfa] p-5">
              <div className="flex items-start justify-between">
                <Highlight tone="blue">Acme Ltd</Highlight>
                <span className="text-right text-[11px] text-ink-muted">
                  Invoice <Highlight tone="blue">INV-4821</Highlight>
                </span>
              </div>
              <div className="space-y-1.5 pt-2">
                {[70, 55, 62].map((w) => (
                  <div key={w} className="flex justify-between gap-6">
                    <span className="h-2 rounded bg-surface-sidebar" style={{ width: `${w}%` }} />
                    <span className="h-2 w-12 rounded bg-surface-sidebar" />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-surface-line pt-3 text-[11px] text-ink-muted">
                <span>
                  Due <Highlight tone="orange">Jan 15, 2027</Highlight>
                </span>
                <span>
                  Total <Highlight tone="green">$4,820.00</Highlight>
                </span>
              </div>
            </div>
          </div>

          <div aria-hidden="true" className="flex items-center justify-center text-ink-ghost">
            <ArrowRightIcon className="h-6 w-6 rotate-90 lg:rotate-0" />
          </div>

          {/* Result */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <div className="rounded-2xl border border-surface-line bg-white p-5 shadow-card">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Extracted fields</p>
              <ul className="mt-3 divide-y divide-surface-line">
                {fields.map((f) => (
                  <li key={f.name} className="py-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-ink-muted">{f.name}</span>
                      <span className="text-sm font-semibold text-ink-strong">{f.value}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-sidebar">
                        <div className="h-full rounded-full bg-notion-green-fg" style={{ width: `${f.confidence}%` }} />
                      </div>
                      <span className="font-mono text-[10px] text-ink-faint">{f.confidence}%</span>
                      <span className="rounded bg-notion-blue-bg px-1 font-mono text-[10px] text-notion-blue-fg">{f.page}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col rounded-2xl border border-surface-line bg-white p-5 shadow-card">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-faint">Audit result</p>
              <p className="mt-3 inline-flex self-start rounded-full bg-notion-orange-bg px-2.5 py-1 text-xs font-semibold text-notion-orange-fg">
                Passed with 1 finding
              </p>
              <ul className="mt-4 space-y-2.5">
                {checks.map((c) => (
                  <li key={c.label} className="flex gap-2 text-xs leading-5 text-ink">
                    <span
                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white ${c.ok ? 'bg-notion-green-fg' : 'bg-notion-orange-fg'}`}
                    >
                      {c.ok ? '✓' : '!'}
                    </span>
                    {c.label}
                  </li>
                ))}
              </ul>
              <p className="mt-auto pt-4 text-[11px] leading-4 text-ink-faint">
                Your webhook receives the outcome, so your code decides what happens next.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Highlight({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`rounded px-1 font-semibold ${TONE[tone].soft}`}>{children}</span>;
}

/* ------------------------------------------------------------------ connect options */

function ConnectOptions() {
  return (
    <section className="py-20">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="Choose how to connect"
          tone="bg-notion-purple-bg text-notion-purple-fg"
          title="Three ways in. Use one or all."
          description="They share the same API keys, so you can start simple and add more later."
        />
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {CONNECT_OPTIONS.map((o) => (
            <a
              key={o.title}
              href={o.href}
              className="group flex flex-col rounded-2xl border border-surface-line bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:border-ink-ghost"
            >
              <div className="flex items-center gap-3">
                <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-white ${TONE[o.tone].solid}`}>{o.icon}</span>
                <div>
                  <h3 className="text-base font-semibold text-ink-strong">{o.title}</h3>
                  <p className="text-xs text-ink-muted">{o.who}</p>
                </div>
              </div>
              <p className="mt-4 flex-1 text-sm leading-6 text-ink">{o.bestFor}</p>
              <code className="mt-4 block truncate rounded-lg bg-surface-soft px-3 py-2 font-mono text-[12px] text-ink-strong">{o.example}</code>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand">
                Read the guide
                <ArrowRightIcon className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ use cases */

function UseCases() {
  const [useCaseId, setUseCaseId] = useState<UseCaseId>('ap');
  const [showCode, setShowCode] = useState(false);
  const useCase = USE_CASES.find((u) => u.id === useCaseId) ?? USE_CASES[0]!;

  return (
    <section id="use-cases" className="scroll-mt-16 bg-surface-soft py-20">
      <div className="mx-auto max-w-6xl px-6">
        <SectionHeading
          eyebrow="Real use cases"
          tone="bg-notion-green-bg text-notion-green-fg"
          title="See it in a real workflow."
          description="Pick a team to see where your app ends, where we take over, and what happens at the end."
        />

        <div className="mt-10 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Use cases">
          {USE_CASES.map((u) => (
            <button
              key={u.id}
              type="button"
              role="tab"
              aria-selected={u.id === useCaseId}
              onClick={() => {
                setUseCaseId(u.id);
                setShowCode(false);
              }}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                u.id === useCaseId ? 'bg-ink-strong text-white shadow-sm' : 'border border-surface-line bg-white text-ink-muted hover:text-ink-strong'
              }`}
            >
              {u.tab}
            </button>
          ))}
        </div>

        <div className="mt-8 rounded-3xl border border-surface-line bg-white p-6 shadow-card md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{useCase.team}</p>
              <h3 className="mt-1.5 text-2xl font-bold tracking-tight text-ink-strong">{useCase.title}</h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {useCase.uses.map((u) => (
                <span key={u} className="rounded-full bg-surface-sidebar px-2.5 py-1 text-[11px] font-medium text-ink">
                  {u}
                </span>
              ))}
            </div>
          </div>

          {/* Flow diagram */}
          <div className="mt-8 flex items-center gap-4 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border-2 border-notion-blue-fg" /> Your app
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-notion-purple-fg" /> Document Intelligence
            </span>
          </div>
          <div className="mt-3 flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
            {useCase.flow.map((node, i) => (
              <Fragment key={node.label}>
                <div
                  className={`flex-1 rounded-xl p-3 ${
                    node.owner === 'di' ? 'bg-notion-purple-bg/70 ring-1 ring-notion-purple-fg/20' : 'border-2 border-notion-blue-fg/30 bg-white'
                  }`}
                >
                  <p className="text-[10px] font-semibold text-ink-faint">STEP {i + 1}</p>
                  <p className="mt-0.5 text-sm font-semibold text-ink-strong">{node.label}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">{node.detail}</p>
                </div>
                <span aria-hidden="true" className="self-center text-ink-ghost">
                  <ArrowRightIcon className="h-4 w-4 rotate-90 lg:rotate-0" />
                </span>
              </Fragment>
            ))}
            <div className="flex flex-col gap-2 lg:w-56">
              {useCase.outcomes.map((o) => (
                <div key={o.label} className={`rounded-xl px-3 py-2.5 text-xs font-semibold ${TONE[o.tone].soft}`}>
                  {o.label}
                </div>
              ))}
            </div>
          </div>

          {/* Before / after */}
          <div className="mt-8 grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-surface-line bg-surface-soft p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-notion-red-fg">Before</p>
              <p className="mt-1.5 text-sm leading-6 text-ink">{useCase.before}</p>
            </div>
            <div className="rounded-xl border border-notion-green-fg/20 bg-notion-green-bg/50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-notion-green-fg">After</p>
              <p className="mt-1.5 text-sm leading-6 text-ink">{useCase.after}</p>
            </div>
          </div>

          <div className="mt-6 border-t border-surface-line pt-5">
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              aria-expanded={showCode}
              className="inline-flex items-center gap-2 text-sm font-medium text-brand"
            >
              <BracesIcon className="h-4 w-4" />
              {showCode ? 'Hide the code' : 'Show the code for this workflow'}
            </button>
            {showCode && (
              <div className="mt-4">
                <CodeBlock label={useCase.label} code={useCase.code} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ CTA */

function StartCta() {
  const steps: Array<{ title: string; body: string; href: string; cta: string }> = [
    { title: 'Create an API key', body: 'Sign in to the console with your admin token.', href: '/developer#keys', cta: 'Open console' },
    { title: 'Upload your first file', body: 'Copy the snippet, add your key, and run it.', href: '/docs#quickstart', cta: 'Quickstart' },
    { title: 'Add a webhook', body: 'Use a free webhook.site URL to watch events arrive.', href: '/developer#webhooks', cta: 'Add webhook' },
  ];

  return (
    <section className="px-6 py-20">
      <div className="mx-auto grid max-w-6xl gap-10 rounded-3xl bg-ink-strong px-6 py-10 text-white md:px-10 md:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h2 className="text-2xl font-bold tracking-tight md:text-3xl">Start in about five minutes.</h2>
          <p className="mt-2 max-w-md text-white/70">Three steps, and you&apos;ll see a real event reach your own URL.</p>
          <ol className="mt-8 space-y-3">
            {steps.map((s, i) => (
              <li key={s.title} className="flex items-center gap-4 rounded-xl bg-white/5 p-3 ring-1 ring-white/10">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-ink-strong">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{s.title}</p>
                  <p className="text-xs text-white/60">{s.body}</p>
                </div>
                <a href={s.href} className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white/20">
                  {s.cta} →
                </a>
              </li>
            ))}
          </ol>
        </div>
        <div className="min-w-0 self-center">
          <CodeBlock label="first-upload.ts" code={QUICKSTART_CODE} />
        </div>
      </div>
    </section>
  );
}
