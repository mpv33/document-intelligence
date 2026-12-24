import { Fragment, useState, type ReactNode } from 'react';
import { publicApiBase } from '../api';
import type { HealthState } from '../lib/useApiHealth';
import { CodeBlock } from './CodeBlock';
import { Footer } from './Footer';
import { Header } from './Header';
import { ArrowRightIcon, BracesIcon, DocumentIcon, UploadIcon } from './icons';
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


type FlowNode = { label: string; detail: string; tone: Tone; owner: 'you' | 'di' };

type UseCaseId = 'healthcare' | 'finance' | 'saas' | 'hr';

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
    id: 'healthcare',
    tab: 'Healthcare',
    title: 'Insurance claims & intake forms verified before billing',
    team: 'Healthcare operations & billing',
    before: 'Billing teams manually transcribe scanned referrals, policy IDs, and CPT codes — leading to denied claims and delayed care.',
    after: 'OCR + custom fields extract patient and policy data with page citations. AI audit checks coverage rules and routes low-confidence values to clinical ops.',
    uses: ['OCR', 'Custom fields', 'AI audit', 'Human approval'],
    flow: [
      { label: 'Claim / intake PDF', detail: 'Scanned fax or portal upload', tone: 'gray', owner: 'you' },
      { label: 'Upload via SDK', detail: 'OCR + layout extraction', tone: 'blue', owner: 'you' },
      { label: 'Custom fields', detail: 'Patient ID, CPT, policy #', tone: 'purple', owner: 'di' },
      { label: 'AI audit', detail: 'Pre-auth & total checks', tone: 'orange', owner: 'di' },
    ],
    outcomes: [
      { label: 'All ≥ 85% and passed → submit to clearinghouse', tone: 'green' },
      { label: 'Missing pre-auth or low confidence → clinical ops queue', tone: 'red' },
    ],
    label: 'healthcare-claim.ts',
    code: `import { DocumentIntelligenceClient } from 'document-intelligence-sdk';

const di = new DocumentIntelligenceClient({ baseUrl: '${DOCS_API}', apiKey: process.env.DI_API_KEY });

export async function processClaim(scan: Uint8Array, fileName: string) {
  const doc = await di.documents.upload(scan, fileName, 'application/pdf');
  await di.documents.waitForDocument(doc.id);

  const fields = await di.documents.fields(
    doc.id,
    'patient name, member ID, date of service, CPT procedure codes, billed amount and pre-authorization number',
  );
  const audit = await di.audits.run(doc.id, {
    instructions: [
      'Line-item procedure charges sum to the total billed amount.',
      'Date of service is within the policy coverage period.',
      'Pre-authorization number is present for procedures over $1,000.',
    ].join('\\n'),
  });

  const needsReview = Object.values(fields.values).some((v) => v.value === null || (v.confidence ?? 0) < 0.85);
  if (audit.outcome === 'passed' && !needsReview) {
    await billing.submitClaim(doc.id, fields.values);
  } else {
    await clinicalOps.enqueue(doc.id, { fields: fields.id, audit: audit.id });
  }
}`,
  },
  {
    id: 'finance',
    tab: 'Finance',
    title: 'Invoices go from inbox to ERP without retyping',
    team: 'Finance & accounts payable',
    before: 'AP staff retype vendor totals, tax, and due dates from every invoice, catching duplicate charges and math errors weeks too late.',
    after: 'Line-item math and dates are verified by code. Clean invoices post straight to your ERP; exceptions go to a reviewer with page-level proof.',
    uses: ['SDK', 'Custom fields', 'AI audit', 'Webhooks'],
    flow: [
      { label: 'Invoice arrives', detail: 'Email or vendor portal', tone: 'gray', owner: 'you' },
      { label: 'Upload via API', detail: 'PDF, DOCX, or scan', tone: 'blue', owner: 'you' },
      { label: 'Custom fields', detail: 'Vendor, total, due date, PO', tone: 'purple', owner: 'di' },
      { label: 'AI audit', detail: 'Math & policy checks', tone: 'orange', owner: 'di' },
    ],
    outcomes: [
      { label: 'All ≥ 85% and passed → create ERP payable', tone: 'green' },
      { label: 'Missing PO or low confidence → AP review', tone: 'red' },
    ],
    label: 'finance-ap.ts',
    code: `const doc = await di.documents.upload(pdf, 'acme-invoice.pdf', 'application/pdf');
await di.documents.waitForDocument(doc.id);

const run = await di.documents.fields(
  doc.id,
  'vendor name, invoice number, total amount, due date and PO number',
);
const audit = await di.audits.run(doc.id, {
  instructions: 'Line items add up to the total\\nDue date is after invoice date\\nPO number is present',
});

const lowConfidence = Object.entries(run.values).filter(([, v]) => (v.confidence ?? 0) < 0.85);
if (audit.outcome === 'passed' && lowConfidence.length === 0) {
  await erp.createPayable(doc.id, run.values);
} else {
  await apQueue.flag(doc.id, { runId: run.id, findings: audit.findings });
}`,
  },
  {
    id: 'saas',
    tab: 'SaaS & Legal',
    title: 'Enterprise MSAs & DPAs audited via SDK or MCP',
    team: 'SaaS RevOps & legal',
    before: 'Deals stall in legal review while teams read 40-page MSAs and security questionnaires to spot non-standard liability caps and renewal traps.',
    after: 'Run playbook checks automatically from your CRM or ask Cursor/Claude via MCP. Every flagged clause cites the exact page for fast redlines.',
    uses: ['MCP server', 'AI audit', 'SDK'],
    flow: [
      { label: 'Customer MSA / DPA', detail: 'CRM upload or MCP chat', tone: 'gray', owner: 'you' },
      { label: 'Run playbook audit', detail: 'Plain-English rules', tone: 'blue', owner: 'you' },
      { label: 'Clause findings', detail: 'Cited by page & block', tone: 'purple', owner: 'di' },
      { label: 'Legal signs off', detail: 'Accept or dismiss', tone: 'orange', owner: 'you' },
    ],
    outcomes: [
      { label: 'All clear → send for e-signature', tone: 'green' },
      { label: 'Flagged clauses → redline with page citations', tone: 'red' },
    ],
    label: 'saas-contracts.ts',
    code: `// Via TypeScript SDK (CRM webhook) or MCP tool (run_audit)
const audit = await di.audits.run(doc.id, {
  instructions: [
    'Liability cap is no more than 12 months of subscription fees.',
    'Auto-renewal requires at least 60 days written notice.',
    'Data processing addendum includes 72-hour breach notification.',
  ].join('\\n'),
});

// Or ask in Cursor / Claude Desktop using MCP:
// → run_audit { "documentId": "doc_msa_92", "instructions": "..." }
for (const f of audit.findings.filter((x) => x.result === 'failed')) {
  await slack.postRedline(doc.id, f.description, f.evidenceIds);
}`,
  },
  {
    id: 'hr',
    tab: 'HR & Recruiting',
    title: 'Candidate resumes screened against role & budget rules',
    team: 'Talent acquisition & HR',
    before: 'Recruiters manually read hundreds of resumes to tally years of experience, check salary fit, and spot missing work authorization details.',
    after: 'Extract structured candidate profiles and run deterministic experience & budget checks. Uncertain fields route to recruiters for one-click approval.',
    uses: ['Custom fields', 'AI audit', 'Human approval'],
    flow: [
      { label: 'Resume uploaded', detail: 'ATS webhook or portal', tone: 'gray', owner: 'you' },
      { label: 'Extract profile', detail: 'Experience, skills, salary', tone: 'blue', owner: 'di' },
      { label: 'Role screening audit', detail: 'Years >= 5, salary <= budget', tone: 'purple', owner: 'di' },
      { label: 'Recruiter review', detail: 'Approve < 85% fields', tone: 'orange', owner: 'you' },
    ],
    outcomes: [
      { label: 'Meets requirements → advance to hiring manager', tone: 'green' },
      { label: 'Missing visa status → trigger recruiter follow-up', tone: 'red' },
    ],
    label: 'hr-screening.ts',
    code: `const doc = await di.documents.upload(pdf, 'priya-sharma-resume-2026.pdf', 'application/pdf');
await di.documents.waitForDocument(doc.id);

const fields = await di.documents.fields(
  doc.id,
  'candidate name, total years of experience, expected salary, notice period and work authorization',
);
const audit = await di.audits.run(doc.id, {
  instructions: [
    'Total experience is at least 5 years.',
    'Expected salary is within the $165,000 role budget.',
    'Work authorization or visa sponsorship status is stated.',
  ].join('\\n'),
});

await ats.syncCandidate(doc.id, { fields: fields.values, outcome: audit.outcome });`,
  },
];


/* ------------------------------------------------------------------ page */

export function DevelopersPage({ health }: { health: HealthState }) {
  return (
    <div className="min-h-screen bg-white font-sans text-ink">
      <Header health={health} />
      <main>
        <Hero />
        <HowItWorks />
        <UseCases />
        <DevelopersCta />
      </main>
      <Footer health={health} />
    </div>
  );
}

/* ------------------------------------------------------------------ hero */

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-32 top-0 h-96 w-96 rounded-full bg-[#2383e2]/20 blur-3xl" />
        <div className="absolute -right-24 top-10 h-96 w-96 rounded-full bg-[#9065b0]/20 blur-3xl" />
        <div className="absolute left-[15%] top-[480px] h-80 w-80 rounded-full bg-[#0f7b6c]/15 blur-3xl" />
        <div className="dot-grid absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_25%,transparent_65%)]" />
      </div>

      <div className="relative mx-auto max-w-6xl px-6 pb-20 pt-16 text-center md:pt-24">
        <span className="inline-flex items-center gap-2 rounded-full border border-surface-line bg-white/80 px-3 py-1 text-xs font-medium text-ink shadow-card backdrop-blur">
          <span className="rounded-full bg-gradient-to-r from-[#2383e2] to-[#9065b0] px-2 py-0.5 font-semibold text-white">
            Platform
          </span>
          REST API · TypeScript SDK · 7 MCP tools
        </span>

        <h1 className="mx-auto mt-7 max-w-4xl text-5xl font-bold leading-[1.05] tracking-tightest text-ink-strong md:text-7xl">
          One API. Every document.
          <br />
          <span className="font-serif font-medium italic">
            <GradientText>Zero glue code</GradientText>
          </span>
          .
        </h1>

        <p className="mx-auto mt-6 max-w-xl text-lg leading-8 text-ink-muted md:text-xl">
          Extract raw JSON, pull custom fields, and run AI audits via REST API, TypeScript SDK, or MCP.
        </p>

        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="/developer"
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#2383e2] to-[#6a5bd6] px-5 py-2.5 text-[15px] font-medium text-white shadow-[0_8px_24px_rgba(35,131,226,0.35)] transition hover:brightness-110"
          >
            Get an API key
            <ArrowRightIcon className="h-4 w-4" />
          </a>
          <a
            href="/docs"
            className="inline-flex items-center gap-2 rounded-lg border border-surface-line bg-white px-5 py-2.5 text-[15px] font-medium text-ink transition hover:bg-surface-sidebar"
          >
            API, SDK &amp; MCP docs
          </a>
        </div>

        <ul className="mx-auto mt-10 flex max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-ink-muted">
          {[
            { value: 'REST API', label: 'upload, JSON, fields & webhooks' },
            { value: 'TypeScript SDK', label: 'typed client & retries' },
            { value: '7 MCP tools', label: 'for Cursor & Claude' },
          ].map((stat) => (
            <li key={stat.value} className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-ink-strong">{stat.value}</span>
              {stat.label}
            </li>
          ))}
        </ul>

        <div className="mx-auto mt-14 max-w-3xl text-left">
          <HeroFlow />
        </div>
      </div>
    </section>
  );
}

function HeroFlow() {
  const stages = ['Read text & scans', 'Map layout & tables', 'Custom fields', 'AI audit'];
  return (
    <div className="rounded-3xl border border-surface-line bg-white/90 p-5 shadow-window backdrop-blur">
      <FlowLane label="Your app" tone="blue">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-notion-blue-bg text-notion-blue-fg">
            <UploadIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-strong">Uploads invoice-4821.pdf</p>
            <p className="truncate font-mono text-[11px] text-ink-muted">POST /api/v1/documents · 201 Created</p>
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
            <p className="font-mono text-[12px] font-semibold text-ink-strong">outcome: &quot;passed&quot;</p>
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
      body: 'Text, tables, and evidence are pulled out. Read it all as JSON in one call.',
      code: 'di.documents.result(id)',
      visual: (
        <ul className="space-y-1.5">
          {[
            ['Read & OCR', '0.4s'],
            ['Layout & tables', '0.6s'],
            ['Evidence & JSON', '0.3s'],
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
      title: 'Ask, review, and check',
      body: 'Get custom fields with confidence scores, approve the uncertain ones, and audit it with AI.',
      code: 'di.audits.run(id, { instructions })',
      visual: (
        <div className="rounded-lg border border-surface-line bg-white p-3">
          <p className="font-mono text-[11px] font-semibold text-ink-strong">audit.outcome</p>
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

/* ------------------------------------------------------------------ use cases */

export function UseCases() {
  const [useCaseId, setUseCaseId] = useState<UseCaseId>('healthcare');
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

function DevelopersCta() {
  return (
    <section className="px-6 py-20">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-[#2383e2] via-[#6a5bd6] to-[#c14c8a] px-8 py-16 text-center text-white shadow-window">
        <div aria-hidden="true" className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/15 blur-2xl" />
        <div aria-hidden="true" className="absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-[#d9730d]/40 blur-3xl" />
        <h2 className="relative text-3xl font-bold tracking-tight md:text-5xl">Start integrating in minutes.</h2>
        <p className="relative mx-auto mt-4 max-w-xl text-lg text-white/80">
          Create a scoped API key, install the TypeScript SDK, or connect our 7-tool MCP server to Cursor or Claude.
        </p>
        <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="/developer"
            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-[15px] font-semibold text-ink-strong transition hover:bg-white/90"
          >
            Get an API key
            <ArrowRightIcon className="h-4 w-4" />
          </a>
          <a
            href="/docs"
            className="inline-flex items-center rounded-lg border border-white/40 px-5 py-2.5 text-[15px] font-medium text-white transition hover:bg-white/10"
          >
            Read the docs
          </a>
        </div>
      </div>
    </section>
  );
}

