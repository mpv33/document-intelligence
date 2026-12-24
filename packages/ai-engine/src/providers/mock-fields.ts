import type { PromptField, PromptFieldType } from 'shared-types';
import type { RawContext } from '../raw-context';
import { toFieldName } from '../prompt-fields';

/**
 * Deterministic stand-ins for the custom-field and audit prompts, used by the
 * mock provider so the full flow works offline and in tests.
 */

interface Line {
  text: string;
  evidenceId: string | null;
  cells?: string[];
}

function section(prompt: string, marker: string, next?: string): string {
  const start = prompt.indexOf(`${marker}:\n`);
  if (start < 0) return '';
  const from = start + marker.length + 2;
  const end = next ? prompt.indexOf(`\n\n${next}:\n`, from) : -1;
  return (end >= 0 ? prompt.slice(from, end) : prompt.slice(from)).trim();
}

function fenced(text: string): string {
  return text.replace(/^<<<\n?/, '').replace(/\n?>>>$/, '').trim();
}

function parseJson<T>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function contextLines(prompt: string): Line[] {
  const raw = parseJson<RawContext | null>(section(prompt, 'RAW_JSON'), null);
  if (!raw) return [];
  const lines: Line[] = [];
  for (const page of raw.pages ?? []) {
    for (const block of page.blocks ?? []) {
      for (const text of block.text.split(/\n+/)) {
        if (text.trim()) lines.push({ text: text.trim(), evidenceId: block.evidenceId });
      }
    }
    for (const table of page.tables ?? []) {
      for (const row of table.rows ?? []) {
        lines.push({ text: row.join(' '), evidenceId: table.evidenceId, cells: row });
      }
    }
  }
  return lines;
}

function words(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim();
}

const GENERIC_WORDS = new Set(['amount', 'value', 'name', 'number', 'the', 'of', 'total']);

function labelCandidates(field: PromptField): string[] {
  const phrase = words(field.name);
  const candidates = [phrase];
  const parts = phrase.split(' ');
  if (parts.length > 1) {
    const meaningful = parts.filter((part) => !GENERIC_WORDS.has(part));
    if (meaningful.length > 0 && meaningful.join(' ') !== phrase) candidates.push(meaningful.join(' '));
    if (parts[0] === 'total' || parts.at(-1) === 'total') candidates.push('total');
  }
  return candidates;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function lookupValue(field: PromptField, lines: Line[]): { value: string; evidenceId: string | null } | null {
  for (const candidate of labelCandidates(field)) {
    const pattern = new RegExp(`(?:^|\\b)${escapeRegex(candidate).replace(/ /g, '\\s*')}\\b\\s*(?:no\\.?|number|#)?\\s*[:#\\-–]?\\s*(.+)$`, 'i');
    for (const line of lines) {
      if (line.cells && line.cells.length > 1) {
        const first = line.cells[0]!.toLowerCase();
        if (first.includes(candidate)) {
          const value = [...line.cells.slice(1)].reverse().find((cell) => cell.trim());
          if (value) return { value: value.trim(), evidenceId: line.evidenceId };
        }
        continue;
      }
      const match = line.text.match(pattern);
      const value = match?.[1]?.trim();
      if (value) return { value, evidenceId: line.evidenceId };
    }
  }
  return null;
}

function answerValues(fields: PromptField[], lines: Line[]) {
  const values: Record<string, { value: string | null; confidence?: number; evidenceIds: string[]; reason?: string }> = {};
  for (const field of fields) {
    const found = lookupValue(field, lines);
    values[field.name] = found
      ? {
          value: found.value,
          confidence: found.evidenceId ? 0.94 : 0.85,
          evidenceIds: found.evidenceId ? [found.evidenceId] : [],
        }
      : { value: null, confidence: 0, evidenceIds: [], reason: `No "${words(field.name)}" label was found in the extracted document.` };
  }
  return values;
}

const NUMBER_HINT = /\b(amount|total|subtotal|sub total|tax|vat|price|cost|fee|fees|balance|discount|shipping|sum|quantity|count)\b/i;
const DATE_HINT = /\b(date|deadline|due|expiry|expiration|effective|termination)\b/i;

function inferType(clause: string): PromptFieldType {
  if (DATE_HINT.test(clause)) return 'date';
  if (NUMBER_HINT.test(clause)) return 'number';
  if (/\b(items|list of|all)\b/i.test(clause)) return 'string[]';
  return 'string';
}

function cleanPhrase(text: string): string {
  return text
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
    .replace(/^(?:please\s+)?(?:get|extract|find|list|give me|show(?: me)?|pull(?: out)?|what is|what are|tell me)\s+/i, '')
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[?.!]+$/, '')
    .trim();
}

export function mockInterpret(prompt: string): { fields: PromptField[] } {
  const userPrompt = fenced(section(prompt, 'USER_PROMPT', 'DOCUMENT_HINT'));
  const clauses = userPrompt
    .split(/,|;|\n|\band\b/i)
    .map(cleanPhrase)
    .filter((clause) => clause.length > 0 && clause.length <= 80);
  const fields = (clauses.length > 0 ? clauses : ['summary']).slice(0, 30).map((clause) => ({
    name: toFieldName(clause),
    type: inferType(clause),
    description: `The ${clause.toLowerCase()} stated in the document.`,
  }));
  return { fields };
}

export function mockAnswer(prompt: string) {
  const fields = parseJson<PromptField[]>(section(prompt, 'FIELDS_JSON', 'RAW_JSON'), []);
  return { values: answerValues(fields, contextLines(prompt)) };
}

const OPERATORS: Array<[RegExp, 'eq' | 'gt' | 'gte' | 'lt' | 'lte']> = [
  [/^on or after$/i, 'gte'],
  [/^(?:after|later than)$/i, 'gt'],
  [/^on or before$/i, 'lte'],
  [/^(?:before|earlier than)$/i, 'lt'],
];

function severityOf(clause: string): 'low' | 'medium' | 'high' | 'critical' {
  if (/\bcritical\b/i.test(clause)) return 'critical';
  if (/\b(must|total|amount|signed|required)\b/i.test(clause)) return 'high';
  if (/\bshould\b/i.test(clause)) return 'medium';
  return 'medium';
}

function sideFields(phrase: string): string[] {
  return phrase
    .split(/\s+(?:plus|\+|and)\s+/i)
    .map((part) => cleanPhrase(part))
    .filter(Boolean);
}

export function mockAuditPlan(prompt: string) {
  const instructions = fenced(section(prompt, 'INSTRUCTIONS', 'DOCUMENT_HINT'));
  const clauses = instructions
    .split(/\n|(?<=[.;])\s+/)
    .map(cleanPhrase)
    .filter(Boolean)
    .slice(0, 25);

  const fields = new Map<string, PromptField>();
  const addField = (phrase: string, type: 'number' | 'date') => {
    const name = toFieldName(phrase);
    if (!fields.has(name)) fields.set(name, { name, type, description: `The ${phrase.toLowerCase()} in the document.` });
    return name;
  };

  const checks = (clauses.length > 0 ? clauses : ['The document content is complete']).map((clause) => {
    const severity = severityOf(clause);
    const dateMatch = clause.match(
      /^(.+?)\s+(?:(?:must|should)\s+)?(?:(?:be|is|fall|falls)\s+)?(on or after|after|later than|on or before|before|earlier than)\s+(.+)$/i,
    );
    if (dateMatch && DATE_HINT.test(clause)) {
      const operator = OPERATORS.find(([pattern]) => pattern.test(dateMatch[2]!))?.[1] ?? 'gt';
      const left = addField(cleanPhrase(dateMatch[1]!), 'date');
      const right = addField(cleanPhrase(dateMatch[3]!), 'date');
      return { description: clause, severity, kind: 'compare', comparison: { valueType: 'date', left: [left], operator, right: [right] } };
    }
    const numberMatch = clause.match(/^(.+?)\s+(?:(?:must|should)\s+)?(?:(?:be|is)\s+)?(?:equal to|equals?|match(?:es)?|=)\s+(.+)$/i);
    if (numberMatch && NUMBER_HINT.test(clause)) {
      const left = sideFields(numberMatch[1]!).map((phrase) => addField(phrase, 'number'));
      const right = sideFields(numberMatch[2]!).map((phrase) => addField(phrase, 'number'));
      if (left.length > 0 && right.length > 0) {
        return { description: clause, severity, kind: 'compare', comparison: { valueType: 'number', left, operator: 'eq', right } };
      }
    }
    return { description: clause, severity, kind: 'judgement' };
  });

  return { checks, fields: Array.from(fields.values()) };
}

const CHECK_STOPWORDS = new Set([
  'must', 'should', 'have', 'with', 'that', 'this', 'document', 'include', 'includes', 'contain', 'contains',
  'present', 'every', 'each', 'valid', 'clearly', 'there', 'stated', 'specified', 'defined', 'named', 'both',
  'such', 'any', 'text', 'than', 'from', 'into', 'are', 'the', 'and', 'not', 'has', 'is',
]);

export function mockAuditEvaluate(prompt: string) {
  const checks = parseJson<Array<{ id: string; description: string }>>(section(prompt, 'CHECKS_JSON', 'FIELDS_JSON'), []);
  const fields = parseJson<PromptField[]>(section(prompt, 'FIELDS_JSON', 'RAW_JSON'), []);
  const lines = contextLines(prompt);
  const corpus = lines.map((line) => line.text.toLowerCase());

  const results = checks.map((check) => {
    const keywords = Array.from(
      new Set(
        check.description
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((word) => word.length > 3 && !CHECK_STOPWORDS.has(word)),
      ),
    );
    if (keywords.length === 0) {
      return { checkId: check.id, result: 'not_applicable', explanation: 'Nothing specific to verify in this check.', evidenceIds: [] };
    }
    const found = keywords.filter((keyword) => corpus.some((text) => text.includes(keyword)));
    const evidenceIds = Array.from(
      new Set(
        lines
          .filter((line) => found.some((keyword) => line.text.toLowerCase().includes(keyword)))
          .map((line) => line.evidenceId)
          .filter((id): id is string => Boolean(id)),
      ),
    ).slice(0, 3);
    const passed = found.length / keywords.length >= 0.5;
    return {
      checkId: check.id,
      result: passed ? 'passed' : 'failed',
      explanation: passed
        ? `The document mentions ${found.join(', ')}.`
        : `The document does not mention ${keywords.filter((keyword) => !found.includes(keyword)).join(', ')}.`,
      evidenceIds,
    };
  });

  return {
    values: answerValues(fields, lines),
    results,
    summary: `Evaluated ${checks.length} judgement checks and read ${fields.length} values from the extracted document.`,
  };
}

const LABEL_LINE = /^([A-Za-z][A-Za-z0-9 /&#.()-]{1,38}?)\s*[:#]\s*(.{1,120})$/;

interface LabelPair {
  label: string;
  value: string;
}

/** Collects `Label: value` pairs from the document's own text, in reading order. */
function labelPairs(prompt: string): LabelPair[] {
  const pairs: LabelPair[] = [];
  const seen = new Set<string>();
  for (const line of contextLines(prompt)) {
    if (line.cells) continue;
    const match = line.text.match(LABEL_LINE);
    if (!match) continue;
    const label = match[1]!.replace(/\s+/g, ' ').trim();
    const key = label.toLowerCase();
    if (!label || /^\d+$/.test(label) || seen.has(key)) continue;
    seen.add(key);
    pairs.push({ label, value: match[2]!.replace(/\s+/g, ' ').trim() });
  }
  return pairs;
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function detectDocumentType(lower: string): string {
  if (/\b(invoice|bill to|subtotal|amount due|due date|purchase order|gstin|vat)\b/.test(lower)) return 'invoice';
  if (/\b(agreement|contract|governing law|indemnit|termination|confidential|hereinafter|parties)\b/.test(lower)) return 'contract';
  if (/\b(resume|curriculum vitae|work experience|education|skills|linkedin|github|bachelor|master)\b/.test(lower)) return 'resume';
  if (/\b(bank statement|account number|opening balance|closing balance|statement period|transactions|debit|credit)\b/.test(lower)) return 'bank statement';
  return 'document';
}

/**
 * Suggestions built from this document's own labels and values. Returns null when
 * the document has too few labelled values, so the template fallback can run.
 */
function contentSuggest(prompt: string, documentType: string) {
  const pairs = labelPairs(prompt);
  if (pairs.length < 2) return null;

  const top = pairs.slice(0, 8);
  const first = top[0]!;
  const second = top[1]!;
  const third = top[2] ?? second;
  const find = (pattern: RegExp) => pairs.find((pair) => pattern.test(pair.label));

  const dateLabels = pairs.filter((pair) => /date|due|expir|effective|period/i.test(pair.label));
  const total = find(/^(grand\s+)?total(\s+(due|amount))?$|amount due|balance due/i);
  const parts = pairs.filter((pair) => pair !== total && /subtotal|tax|vat|discount|fee/i.test(pair.label));

  const fieldsPlaceholder = `e.g. ${joinList(top.slice(0, 4).map((pair) => pair.label))}`;
  const fieldsSuggestions = [
    clip(`Extract ${joinList(top.slice(0, 3).map((pair) => pair.label))}`, 88),
    clip(
      top.length >= 5
        ? `Extract ${joinList(top.slice(2, 5).map((pair) => pair.label))}`
        : `Extract ${joinList(top.map((pair) => pair.label))}`,
      88,
    ),
    clip(
      dateLabels.length >= 2
        ? `List all dates including ${joinList(dateLabels.slice(0, 3).map((pair) => pair.label))}`
        : `Extract all ${documentType} fields (${joinList(top.slice(0, 4).map((pair) => pair.label))})`,
      88,
    ),
  ];

  const auditSuggestions = [
    `- ${joinList(top.slice(0, 3).map((pair) => pair.label))} are all filled in.\n- ${first.label} is shown with a clear, readable value.`,
    dateLabels.length >= 2
      ? `- ${dateLabels[0]!.label} and ${dateLabels[1]!.label} are in a logical order.\n- Both dates are complete and consistently formatted.`
      : `- ${second.label} is consistent with ${first.label}.\n- ${third.label} is present and not blank.`,
    total && parts.length > 0
      ? `- ${total.label} matches ${joinList(parts.map((pair) => pair.label))} combined.\n- Currency is consistent across the amounts.`
      : `- ${first.label} and ${second.label} do not conflict with each other.\n- No values are cut off or unreadable.`,
  ];

  const auditPlaceholder = `e.g.\n- ${top[0]!.label} is present.\n- ${dateLabels.length >= 2 ? `${dateLabels[0]!.label} and ${dateLabels[1]!.label} are in a logical order.` : `${second.label} is consistent with ${first.label}.`}\n- ${third.label} is filled in.`;

  return { documentType, fieldsPlaceholder, fieldsSuggestions, auditPlaceholder, auditSuggestions };
}

export function mockSuggest(prompt: string) {
  const raw = section(prompt, 'RAW_JSON');
  const lower = raw.toLowerCase();

  const fromContent = contentSuggest(prompt, detectDocumentType(lower));
  if (fromContent) return fromContent;

  if (/\b(invoice|bill to|subtotal|amount due|due date|purchase order|gstin|vat)\b/.test(lower)) {
    return {
      documentType: 'invoice',
      fieldsPlaceholder: 'e.g. invoice number, vendor name, subtotal, tax, total amount and due date',
      fieldsSuggestions: [
        'Invoice number, vendor name, invoice date and due date',
        'Subtotal, tax amount, total amount and currency',
        'All line items, quantities, unit prices and payment terms',
      ],
      auditPlaceholder: 'e.g.\n- Total must equal subtotal plus tax.\n- Due date must be after the invoice date.\n- Vendor name and invoice number are present.',
      auditSuggestions: [
        '- Total must equal subtotal plus tax.\n- Due date must be after the invoice date.\n- Invoice number and vendor name are present.',
        '- Purchase order number is present.\n- Payment terms and bank details are clearly stated.',
        '- Tax rate or tax ID is shown.\n- Currency is consistent across all line items and the total.',
      ],
    };
  }

  if (/\b(agreement|contract|governing law|indemnit|termination|confidential|hereinafter|parties)\b/.test(lower)) {
    return {
      documentType: 'contract',
      fieldsPlaceholder: 'e.g. party names, effective date, term length, notice period and governing law',
      fieldsSuggestions: [
        'Names of the parties, effective date and end date',
        'Payment terms, fees, liability cap and renewal terms',
        'Termination notice period, confidentiality and governing law',
      ],
      auditPlaceholder: 'e.g.\n- Both parties and the effective date are named.\n- End date is after the effective date.\n- Termination notice period and governing law are stated.',
      auditSuggestions: [
        '- Both parties and the effective date are clearly named.\n- End date is after the effective date.\n- Governing law and jurisdiction are specified.',
        '- Liability cap is explicitly defined.\n- Auto-renewal and cancellation notice period are stated.',
        '- Confidentiality obligations are included.\n- Signature blocks or execution dates are present.',
      ],
    };
  }

  if (/\b(resume|curriculum vitae|work experience|education|skills|linkedin|github|bachelor|master)\b/.test(lower)) {
    return {
      documentType: 'resume',
      fieldsPlaceholder: 'e.g. candidate name, email, phone, current role, years of experience and key skills',
      fieldsSuggestions: [
        'Candidate full name, email, phone number and location',
        'Companies, job titles and employment dates',
        'Education degrees, institutions and technical skills',
      ],
      auditPlaceholder: 'e.g.\n- Full name and at least one contact method are present.\n- Employment dates are chronological without unexplained gaps.\n- Education or relevant skills are listed.',
      auditSuggestions: [
        '- Full name, email, and phone number are present.\n- Work experience includes company names, titles, and dates.',
        '- Education section lists degree and institution.\n- Technical or domain skills are clearly listed.',
        '- All dates are valid and consistent.\n- No missing or unreadable sections.',
      ],
    };
  }

  if (/\b(bank statement|account number|opening balance|closing balance|statement period|transactions|debit|credit)\b/.test(lower)) {
    return {
      documentType: 'bank statement',
      fieldsPlaceholder: 'e.g. account holder, account number, statement period, opening balance and closing balance',
      fieldsSuggestions: [
        'Account holder name, bank name and account number',
        'Statement start date, end date, opening balance and closing balance',
        'Total deposits, total withdrawals and largest transactions',
      ],
      auditPlaceholder: 'e.g.\n- Statement end date is after start date.\n- Closing balance is present and matches account summary.\n- Account holder and bank name are shown.',
      auditSuggestions: [
        '- Statement end date is after the start date.\n- Opening balance and closing balance are both stated.',
        '- Account holder name and account number are present.\n- Currency is clearly indicated.',
      ],
    };
  }

  // Fallback: derive label hints from extracted text lines (e.g. "Key: Value")
  const lines = contextLines(prompt);
  const labels = Array.from(
    new Set(
      lines
        .map((line) => line.text.match(/^([A-Za-z][A-Za-z0-9 /&-]{2,28})\s*:/)?.[1]?.trim().toLowerCase())
        .filter((label): label is string => Boolean(label)),
    ),
  ).slice(0, 5);

  const labelList = labels.length >= 2 ? labels.join(', ') : 'title, date, author, key entities and summary points';
  return {
    documentType: 'document',
    fieldsPlaceholder: `e.g. ${labelList}`,
    fieldsSuggestions: [
      labels.length >= 2 ? `Extract ${labelList}` : 'Document title, date, author and key entities',
      'All dates, amounts, reference numbers and named people or organizations',
      'Key topics, obligations, or action items mentioned in this document',
    ],
    auditPlaceholder: 'e.g.\n- Document title, date, and source or author are present.\n- All dates and numeric values are consistent.\n- No missing or unreadable sections.',
    auditSuggestions: [
      '- Document title and date are present.\n- Key entities and reference numbers are clearly stated.',
      '- All dates and numeric totals are internally consistent.\n- No garbled OCR or missing pages.',
    ],
  };
}
