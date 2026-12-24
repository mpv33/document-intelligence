import type {
  AiAuditFinding,
  AiAuditRun,
  AuthSession,
  DocumentRecord,
  DocumentSuggestions,
  EvidenceRef,
  FieldRun,
  FieldValueReview,
  JobRecord,
  NormalizedDocument,
  PromptField,
  PromptFieldValue,
  SavedPrompt,
} from '../types';

export const DEMO_DOC_ID = 'demo_res_priya_2026';
export const DEMO_PDF_URL = '/demo/priya-sharma-resume-2026.pdf';
const DEMO_SHA256 = 'd7e2b82d0063397f1996486f1e2336fc0b78e20f2cf2d67bf5df89a9988219b9';
const DEMO_SIZE = 3346;
const NOW = '2026-12-24T10:30:00.000Z';
const MODEL = { provider: 'demo', model: 'sample-results', promptVersion: 'demo-1' };

export const DEMO_SESSION: AuthSession = {
  user: { id: 'demo_user', email: 'guest@demo.local', name: 'Guest', createdAt: NOW },
  org: { id: 'demo_org', name: 'Demo workspace', slug: 'demo', createdAt: NOW },
  orgs: [],
  role: 'org_admin',
};

export function isDemoRoute(): boolean {
  return typeof window !== 'undefined' && (window.location.pathname === '/demo' || window.location.pathname.startsWith('/demo/'));
}

const LINES = [
  'PRIYA SHARMA',
  'Senior Full-Stack Software Engineer | Austin, TX (Open to Hybrid)',
  'priya.sharma@example.com | +1 (512) 555-0194 | linkedin.com/in/priyasharma-dev',
  'Target Role: Senior Full-Stack Engineer (Req #ENG-2026-108)',
  'Expected Base Salary: $158,000 / year',
  'Notice Period: 30 days (flexible after handover)',
  'Availability: February 2027',
  'TECHNICAL SKILLS: TypeScript, JavaScript, Python, SQL, React, Node.js, Express, PostgreSQL, Redis, Docker, AWS',
  'EDUCATION: B.S. in Computer Science - University of Texas at Austin (2016 - 2020)',
];

function evidence(id: string, blockId: string, text: string, confidence: number): EvidenceRef {
  return { id, documentId: DEMO_DOC_ID, source: 'embedded-text', location: { pageNumber: 1, blockId }, text, confidence };
}

const EVIDENCE: EvidenceRef[] = [
  evidence('ev_01', 'blk_1', 'PRIYA SHARMA', 0.99),
  evidence('ev_02', 'blk_2', 'Senior Full-Stack Software Engineer | Austin, TX (Open to Hybrid)', 0.97),
  evidence('ev_03', 'blk_3', 'priya.sharma@example.com | +1 (512) 555-0194', 0.99),
  evidence('ev_04', 'blk_4', 'Target Role: Senior Full-Stack Engineer (Req #ENG-2026-108)', 0.98),
  evidence('ev_05', 'blk_5', 'Expected Base Salary: $158,000 / year', 0.96),
  evidence('ev_06', 'blk_6', 'Notice Period: 30 days (flexible after handover)', 0.76),
  evidence('ev_07', 'blk_8', 'TECHNICAL SKILLS: TypeScript, JavaScript, Python, SQL, React, Node.js, PostgreSQL, AWS', 0.95),
  { id: 'ev_08', documentId: DEMO_DOC_ID, source: 'layout', location: { pageNumber: 1, tableId: 'tbl_1' }, text: 'Work experience table (6.5 years total)', confidence: 0.97 },
];

const TABLE_ROWS = [
  ['Company', 'Role', 'Dates', 'Duration'],
  ['CloudScale Systems', 'Senior Software Engineer', 'Jul 2024 - Present', '2.5 yrs'],
  ['Northstar FinTech', 'Software Engineer II', 'Jan 2022 - Jun 2024', '2.5 yrs'],
  ['BrightPath Labs', 'Full-Stack Developer', 'Jul 2020 - Dec 2021', '1.5 yrs'],
];

const TABLE = {
  id: 'tbl_1',
  pageNumber: 1,
  rows: TABLE_ROWS.length,
  columns: 4,
  cells: TABLE_ROWS.flatMap((row, r) => row.map((text, c) => ({ row: r, column: c, text }))),
  evidenceId: 'ev_08',
};

const STAGES = ['ingestion', 'detection', 'parsing', 'scan-detection', 'ocr', 'layout', 'evidence', 'normalization'].map((name, i) => ({
  name,
  status: name === 'ocr' ? 'skipped' : 'completed',
  durationMs: [11, 4, 290, 16, 0, 390, 240, 88][i],
  message: name === 'ocr' ? 'Text layer found, OCR not needed.' : undefined,
}));

const PAGE_TEXT = [
  ...LINES.slice(0, 7),
  'WORK EXPERIENCE',
  ...TABLE_ROWS.map((r) => r.join(' | ')),
  'KEY ACHIEVEMENTS',
  '- Architected multi-tenant REST API serving 40M monthly requests with 99.95% uptime.',
  '- Cut frontend bundle size by 42% and reduced dashboard load time from 3.4s to 0.9s.',
  '- Mentored 4 junior engineers and led SOC 2 audit readiness for backend services.',
  ...LINES.slice(7),
].join('\n');

const DEMO_RESULT: NormalizedDocument = {
  id: DEMO_DOC_ID,
  source: { filename: 'priya-sharma-resume-2026.pdf', mimeType: 'application/pdf', sizeBytes: DEMO_SIZE, checksum: DEMO_SHA256 },
  status: 'completed',
  metadata: { title: 'Priya Sharma — Senior Full-Stack Engineer Resume', pageCount: 1, format: 'PDF 1.4', producer: 'Candidate Resume' },
  pages: [
    {
      pageNumber: 1,
      width: 612,
      height: 792,
      text: PAGE_TEXT,
      isScanned: false,
      ocrApplied: false,
      blocks: LINES.map((text, i) => ({
        id: `blk_${i + 1}`,
        type: i === 0 ? 'heading' : 'paragraph',
        text,
        evidenceId: EVIDENCE.find((e) => e.location.blockId === `blk_${i + 1}`)?.id,
      })),
      tables: [TABLE],
      evidenceIds: EVIDENCE.map((e) => e.id),
    },
  ],
  text: PAGE_TEXT,
  tables: [TABLE],
  evidence: EVIDENCE,
  warnings: [],
  errors: [],
  processing: { stages: STAGES, startedAt: NOW, completedAt: NOW, durationMs: STAGES.reduce((sum, s) => sum + (s.durationMs ?? 0), 0) },
};

const DEMO_DOCUMENT: DocumentRecord = {
  id: DEMO_DOC_ID,
  orgId: 'demo_org',
  filename: 'priya-sharma-resume-2026.pdf',
  mimeType: 'application/pdf',
  sizeBytes: DEMO_SIZE,
  status: 'completed',
  createdAt: NOW,
  updatedAt: NOW,
};

const DEMO_JOBS: JobRecord[] = [
  {
    id: 'job_demo_1',
    documentId: DEMO_DOC_ID,
    type: 'process',
    status: 'succeeded',
    attempts: 1,
    maxAttempts: 3,
    runAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    completedAt: NOW,
  },
];

const DEMO_SUGGESTIONS: DocumentSuggestions = {
  documentId: DEMO_DOC_ID,
  documentType: 'resume',
  fieldsPlaceholder: 'e.g. candidate name, total years of experience, expected salary, notice period and work authorization',
  fieldsSuggestions: [
    'Candidate name, total years of experience, expected salary, notice period and work authorization',
    'Email, location, target role, education and core technical skills',
    'Each past employer with role title, dates and duration',
  ],
  auditPlaceholder:
    '- Total experience is at least 5 years\n- Expected salary is within the $165,000 role budget\n- Work authorization or visa sponsorship status is stated',
  auditSuggestions: [
    '- Total experience is at least 5 years\n- Expected salary is within the $165,000 role budget\n- Work authorization or visa sponsorship status is stated',
    '- Candidate has TypeScript, React, and PostgreSQL experience\n- Notice period is 60 days or less',
    '- Contact email and phone number are present\n- Education degree is listed',
  ],
  ...MODEL,
  generatedAt: NOW,
};

type ValueSpec = [name: string, type: PromptField['type'], description: string, value: PromptFieldValue];

const v = (value: PromptFieldValue['value'], confidence: number, evidenceIds: string[], reason?: string): PromptFieldValue => ({
  value,
  confidence,
  evidenceIds,
  ...(reason ? { reason } : {}),
});

const FIELD_SETS: Array<{ match: RegExp; specs: ValueSpec[] }> = [
  {
    match: /email|location|education|skill/i,
    specs: [
      ['email', 'string', 'Candidate email address', v('priya.sharma@example.com', 0.99, ['ev_03'])],
      ['location', 'string', 'Candidate location', v('Austin, TX', 0.97, ['ev_02'])],
      ['targetRole', 'string', 'Target job role', v('Senior Full-Stack Engineer', 0.98, ['ev_04'])],
      ['skills', 'string[]', 'Core technical skills', v(['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'AWS'], 0.95, ['ev_07'])],
    ],
  },
  {
    match: /employer|company|role title|duration/i,
    specs: [
      ['employers', 'string[]', 'Past employers', v(TABLE_ROWS.slice(1).map((r) => r[0]!), 0.97, ['ev_08'])],
      ['roles', 'string[]', 'Job titles held', v(TABLE_ROWS.slice(1).map((r) => r[1]!), 0.96, ['ev_08'])],
      ['durations', 'string[]', 'Duration per role', v(['2.5 yrs', '2.5 yrs', '1.5 yrs'], 0.84, ['ev_08'])],
    ],
  },
  {
    match: /.*/,
    specs: [
      ['candidateName', 'string', 'Full name of candidate', v('Priya Sharma', 0.99, ['ev_01'])],
      ['totalExperienceYears', 'number', 'Total years of engineering experience', v(6.5, 0.97, ['ev_08'])],
      ['expectedSalaryUsd', 'number', 'Expected annual base salary (USD)', v(158000, 0.96, ['ev_05'])],
      ['noticePeriod', 'string', 'Notice period before joining', v('30 days (flexible)', 0.76, ['ev_06'])],
      ['workAuthorization', 'string', 'Work authorization / visa status', v(null, 0, [], 'No work authorization or visa status appears in the resume.')],
    ],
  },
];

function buildFieldRun(prompt: string, createdAt: string): FieldRun {
  const specs = FIELD_SETS.find((set) => set.match.test(prompt))!.specs;
  return {
    id: `fld_demo_${Date.parse(createdAt)}`,
    documentId: DEMO_DOC_ID,
    prompt,
    fields: specs.map(([name, type, description]) => ({ name, type, description })),
    values: Object.fromEntries(specs.map(([name, , , value]) => [name, value])),
    ...MODEL,
    contextTrimmed: false,
    durationMs: 1720,
    createdAt,
  };
}

function buildAuditRun(instructions: string, createdAt: string): AiAuditRun {
  const findings: AiAuditFinding[] = [
    {
      id: 'f1',
      checkId: 'c1',
      description: 'Total experience is at least 5 years',
      severity: 'high',
      result: 'passed',
      explanation: 'Work history sums to 6.5 years (2.5 + 2.5 + 1.5), which meets the 5-year minimum.',
      evidenceIds: ['ev_08'],
      computed: { values: { role1: 2.5, role2: 2.5, role3: 1.5, minimumYears: 5 }, left: 6.5, right: 5 },
    },
    {
      id: 'f2',
      checkId: 'c2',
      description: 'Expected salary is within the $165,000 role budget',
      severity: 'high',
      result: 'passed',
      explanation: 'Expected base salary of $158,000 is within the $165,000 maximum budget for Req #ENG-2026-108.',
      evidenceIds: ['ev_05', 'ev_04'],
      computed: { values: { expectedSalary: 158000, budgetMax: 165000 }, left: 158000, right: 165000 },
    },
    {
      id: 'f3',
      checkId: 'c3',
      description: 'Work authorization or visa sponsorship status is stated',
      severity: 'medium',
      result: 'failed',
      explanation: 'The resume does not state work authorization or whether visa sponsorship is required — recruiter follow-up needed.',
      evidenceIds: [],
    },
  ];
  return {
    id: `aud_demo_${Date.parse(createdAt)}`,
    documentId: DEMO_DOC_ID,
    instructions,
    checks: [
      { id: 'c1', description: 'Total experience is at least 5 years', severity: 'high', kind: 'compare', comparison: { valueType: 'number', left: ['role1', 'role2', 'role3'], operator: 'gte', right: ['minimumYears'] } },
      { id: 'c2', description: 'Expected salary is within the $165,000 role budget', severity: 'high', kind: 'compare', comparison: { valueType: 'number', left: ['expectedSalary'], operator: 'lte', right: ['budgetMax'] } },
      { id: 'c3', description: 'Work authorization or visa sponsorship status is stated', severity: 'medium', kind: 'judgement' },
    ],
    findings,
    outcome: 'needs_review',
    summary: '2 screening checks passed. 1 needs review: work authorization status is missing from the resume.',
    ...MODEL,
    contextTrimmed: false,
    durationMs: 2140,
    createdAt,
    updatedAt: createdAt,
  };
}

let fieldRuns: FieldRun[] = [buildFieldRun(DEMO_SUGGESTIONS.fieldsSuggestions[0]!, NOW)];
let auditRuns: AiAuditRun[] = [buildAuditRun(DEMO_SUGGESTIONS.auditSuggestions[0]!, NOW)];
let savedPrompts: SavedPrompt[] = [];

function ok(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, data }), { status, headers: { 'Content-Type': 'application/json' } });
}

function fail(message: string, status = 403): Response {
  return new Response(JSON.stringify({ success: false, error: { message } }), { status, headers: { 'Content-Type': 'application/json' } });
}

function readBody<T>(init: RequestInit): Partial<T> {
  return typeof init.body === 'string' ? (JSON.parse(init.body) as Partial<T>) : {};
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
const docPath = `/documents/${DEMO_DOC_ID}`;

export async function handleDemoFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input, window.location.origin);
  const path = url.pathname.replace(/^\/api\/v1/, '');
  const method = (init.method ?? 'GET').toUpperCase();

  if (path === '/health') return ok({ status: 'ok', milestone: 'demo', maxSizeBytes: 25 * 1024 * 1024 });
  if (path === '/documents' && method === 'GET') return ok([DEMO_DOCUMENT]);
  if (path === '/documents' && method === 'POST') return fail('Create a free account to upload your own documents.');
  if (path === docPath && method === 'GET') return ok(DEMO_DOCUMENT);
  if (path === docPath) return fail('The sample document can’t be deleted in the demo.');
  if (path === `${docPath}/result`) return ok(DEMO_RESULT);
  if (path === `${docPath}/file`) return fetch(DEMO_PDF_URL, { method });
  if (path === `${docPath}/verify`) {
    return ok({ documentId: DEMO_DOC_ID, sizeBytes: DEMO_SIZE, sha256: DEMO_SHA256, expectedSha256: DEMO_SHA256, valid: true });
  }
  if (path === `${docPath}/reprocess`) return fail('Reprocessing is available after you sign up.');
  if (path === '/jobs') return ok(DEMO_JOBS);
  if (path === `${docPath}/suggestions`) return ok(DEMO_SUGGESTIONS);

  if (path === `${docPath}/fields` && method === 'GET') return ok(fieldRuns);
  if (path === `${docPath}/fields` && method === 'POST') {
    const prompt = readBody<{ prompt: string }>(init).prompt?.trim() || DEMO_SUGGESTIONS.fieldsSuggestions[0]!;
    await delay(900);
    const run = buildFieldRun(prompt, new Date().toISOString());
    fieldRuns = [run, ...fieldRuns];
    return ok(run, 201);
  }

  const fieldReview = path.match(/^\/documents\/[^/]+\/fields\/([^/]+)\/values\/([^/]+)$/);
  if (fieldReview && method === 'PATCH') {
    const runId = decodeURIComponent(fieldReview[1]!);
    const fieldName = decodeURIComponent(fieldReview[2]!);
    const body = readBody<{ status: FieldValueReview['status']; editedValue: FieldValueReview['editedValue']; note: string }>(init);
    const run = fieldRuns.find((r) => r.id === runId);
    const current = run?.values[fieldName];
    if (!run || !current || !body.status) return fail('Value not found.', 404);
    const review: FieldValueReview = {
      status: body.status,
      ...(body.status === 'edited' ? { editedValue: body.editedValue ?? null } : {}),
      ...(body.note ? { note: body.note } : {}),
      reviewedBy: DEMO_SESSION.user.email,
      reviewedAt: new Date().toISOString(),
    };
    const updated: FieldRun = { ...run, values: { ...run.values, [fieldName]: { ...current, review } } };
    fieldRuns = fieldRuns.map((r) => (r.id === runId ? updated : r));
    return ok(updated);
  }

  if (path === `${docPath}/audits` && method === 'GET') return ok(auditRuns);
  if (path === `${docPath}/audits` && method === 'POST') {
    const instructions = readBody<{ instructions: string }>(init).instructions?.trim() || DEMO_SUGGESTIONS.auditSuggestions[0]!;
    await delay(1200);
    const run = buildAuditRun(instructions, new Date().toISOString());
    auditRuns = [run, ...auditRuns];
    return ok(run, 201);
  }

  const findingReview = path.match(/^\/audits\/([^/]+)\/findings\/([^/]+)$/);
  if (findingReview && method === 'PATCH') {
    const runId = decodeURIComponent(findingReview[1]!);
    const findingId = decodeURIComponent(findingReview[2]!);
    const body = readBody<{ status: 'accepted' | 'dismissed'; note: string }>(init);
    const run = auditRuns.find((r) => r.id === runId);
    if (!run || !body.status) return fail('Finding not found.', 404);
    const reviewedAt = new Date().toISOString();
    const updated: AiAuditRun = {
      ...run,
      updatedAt: reviewedAt,
      findings: run.findings.map((f) =>
        f.id === findingId
          ? { ...f, review: { status: body.status!, ...(body.note ? { note: body.note } : {}), reviewedBy: DEMO_SESSION.user.email, reviewedAt } }
          : f,
      ),
    };
    auditRuns = auditRuns.map((r) => (r.id === runId ? updated : r));
    return ok(updated);
  }

  if (path === '/saved-prompts' && method === 'GET') {
    const kind = url.searchParams.get('kind');
    return ok(savedPrompts.filter((p) => !kind || p.kind === kind));
  }
  if (path === '/saved-prompts' && method === 'POST') {
    const body = readBody<{ kind: SavedPrompt['kind']; name: string; text: string }>(init);
    const prompt: SavedPrompt = {
      id: `sp_demo_${Date.now()}`,
      kind: body.kind ?? 'fields',
      name: body.name ?? 'Saved prompt',
      text: body.text ?? '',
      createdAt: new Date().toISOString(),
    };
    savedPrompts = [prompt, ...savedPrompts];
    return ok(prompt, 201);
  }
  const savedPromptDelete = path.match(/^\/saved-prompts\/([^/]+)$/);
  if (savedPromptDelete && method === 'DELETE') {
    savedPrompts = savedPrompts.filter((p) => p.id !== decodeURIComponent(savedPromptDelete[1]!));
    return ok({ deleted: true });
  }

  return fail('Sign up to use this with your own documents.');
}
