import type { AuditConfigInput, AuditDateOrder, AuditSeverity } from '../types';

export type FieldType = 'string' | 'number' | 'boolean' | 'date' | 'string[]';
export type CompareSymbol = '=' | '!=' | '<' | '<=' | '>' | '>=';
export type ConditionSymbol = CompareSymbol | 'exists' | 'missing';

export interface SchemaCondition {
  field: string;
  op: ConditionSymbol;
  value?: string | number | boolean;
}

export interface SchemaField {
  name: string;
  type?: FieldType;
  /** Tells the AI what to look for. */
  description?: string;
  required?: boolean;
  severity?: AuditSeverity;
  min?: number;
  max?: number;
  notBefore?: string;
  notAfter?: string;
  /** Regex the value must match. */
  pattern?: string;
  allowedValues?: string[];
  /** All checks on this field apply only when this holds. */
  when?: SchemaCondition;
}

export interface CrossCheck {
  left: string;
  op: CompareSymbol;
  right: string;
  tolerance?: number;
  severity?: AuditSeverity;
  when?: SchemaCondition;
}

export interface AuditSchema {
  name?: string;
  fields?: SchemaField[];
  crossChecks?: CrossCheck[];
  textMustContain?: string[];
  textMustNotContain?: string[];
  aiCheck?: string;
  failOn?: AuditSeverity;
  /** How numeric dates such as 03/04/2026 are read. Defaults to auto. */
  dateOrder?: AuditDateOrder;
}

export const DATE_ORDERS: { id: AuditDateOrder; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'dmy', label: 'Day first (DD/MM)' },
  { id: 'mdy', label: 'Month first (MM/DD)' },
];

const SYMBOL_TO_OP = { '=': 'eq', '!=': 'neq', '<': 'lt', '<=': 'lte', '>': 'gt', '>=': 'gte' } as const;
const OP_TO_SYMBOL: Record<string, CompareSymbol> = { eq: '=', neq: '!=', lt: '<', lte: '<=', gt: '>', gte: '>=' };

export const SEVERITIES: AuditSeverity[] = ['info', 'low', 'medium', 'high', 'critical'];
const FIELD_TYPES: FieldType[] = ['string', 'number', 'date', 'boolean', 'string[]'];

export const FORMATS: { id: string; label: string; pattern: string; example: string }[] = [
  { id: 'email', label: 'Email', pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$', example: 'e.g. hr@acme.com, jobs@acme.com' },
  { id: 'phone', label: 'Phone', pattern: '^\\+?[0-9 ()-]{7,20}$', example: 'e.g. +91 98765 43210' },
  { id: 'url', label: 'URL', pattern: '^https?://\\S+$', example: 'e.g. https://acme.com' },
  { id: 'pan', label: 'PAN (India)', pattern: '^[A-Z]{5}[0-9]{4}[A-Z]$', example: 'e.g. ABCDE1234F' },
  { id: 'gstin', label: 'GSTIN (India)', pattern: '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$', example: 'e.g. 27ABCDE1234F1Z5' },
  { id: 'ifsc', label: 'IFSC (India)', pattern: '^[A-Z]{4}0[A-Z0-9]{6}$', example: 'e.g. HDFC0001234' },
  { id: 'aadhaar', label: 'Aadhaar (India)', pattern: '^[2-9][0-9]{3}\\s?[0-9]{4}\\s?[0-9]{4}$', example: 'e.g. 2345 6789 0123' },
  { id: 'iban', label: 'IBAN', pattern: '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$', example: 'e.g. DE89370400440532013000' },
  { id: 'zip', label: 'PIN / ZIP code', pattern: '^[0-9]{5,6}(-[0-9]{4})?$', example: 'e.g. 560001, 110001' },
];

function isoDate(offsetYears = 0): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + offsetYears);
  return d.toISOString().slice(0, 10);
}

const formatPattern = (id: string) => FORMATS.find((f) => f.id === id)!.pattern;

/** Ready-made starting points for common industry audits. Loaded into the editor only, never saved automatically. */
const PRESET_ORDER = ['resume', 'invoice', 'contract', 'kyc', 'bank-statement', 'purchase-order', 'insurance-claim'];

export function getUseCasePresets(): { id: string; label: string; summary: string; schema: AuditSchema }[] {
  const today = isoDate();
  const presets: { id: string; label: string; summary: string; schema: AuditSchema }[] = [
    {
      id: 'invoice',
      label: 'Invoice · Accounts payable',
      summary: 'Verify supplier invoices before payment.',
      schema: {
        name: 'Invoice – AP audit',
        fields: [
          { name: 'invoiceNumber', type: 'string', description: 'Invoice number or ID', required: true, severity: 'high' },
          { name: 'vendorName', type: 'string', description: 'Supplier legal name', required: true, severity: 'high' },
          { name: 'vendorGstin', type: 'string', description: 'Supplier GSTIN / tax ID', pattern: formatPattern('gstin'), severity: 'medium' },
          { name: 'invoiceDate', type: 'date', description: 'Invoice issue date', required: true, notAfter: today, severity: 'high' },
          { name: 'dueDate', type: 'date', description: 'Payment due date', severity: 'medium' },
          { name: 'currency', type: 'string', description: 'Currency code', allowedValues: ['INR', 'USD', 'EUR', 'GBP'], severity: 'medium' },
          { name: 'subtotal', type: 'number', description: 'Amount before tax', min: 0, severity: 'medium' },
          { name: 'taxAmount', type: 'number', description: 'Total tax amount', min: 0, severity: 'medium' },
          { name: 'totalAmount', type: 'number', description: 'Total amount payable', required: true, min: 0, max: 10000000, severity: 'critical' },
          {
            name: 'poNumber',
            type: 'string',
            description: 'Purchase order reference',
            required: true,
            severity: 'high',
            when: { field: 'totalAmount', op: '>', value: 100000 },
          },
        ],
        crossChecks: [
          { left: 'dueDate', op: '>=', right: 'invoiceDate', severity: 'high' },
          { left: 'totalAmount', op: '>=', right: 'subtotal', tolerance: 0.01, severity: 'high' },
        ],
        textMustContain: ['invoice'],
        aiCheck:
          'Check that subtotal plus tax equals the total. Flag duplicate line items, unusual charges, missing payment terms, or changed bank details.',
        failOn: 'high',
      },
    },
    {
      id: 'kyc',
      label: 'KYC · Identity verification',
      summary: 'Validate ID documents during customer onboarding.',
      schema: {
        name: 'KYC – Identity check',
        fields: [
          { name: 'fullName', type: 'string', description: 'Full name of the holder', required: true, severity: 'critical' },
          { name: 'dateOfBirth', type: 'date', description: 'Date of birth', required: true, notAfter: isoDate(-18), severity: 'critical' },
          {
            name: 'documentType',
            type: 'string',
            description: 'Type of ID document',
            required: true,
            allowedValues: ['PAN', 'Aadhaar', 'Passport', 'Driving Licence', 'Voter ID'],
            severity: 'high',
          },
          { name: 'documentNumber', type: 'string', description: 'ID number on the document', required: true, severity: 'critical' },
          { name: 'expiryDate', type: 'date', description: 'Document expiry date', notBefore: today, severity: 'critical' },
          { name: 'address', type: 'string', description: 'Residential address', severity: 'medium' },
        ],
        crossChecks: [{ left: 'expiryDate', op: '>', right: 'dateOfBirth', severity: 'high' }],
        textMustNotContain: ['specimen', 'sample'],
        aiCheck: 'Flag signs of tampering: mismatched names or dates, edited text, or an ID number that looks altered.',
        failOn: 'high',
      },
    },
    {
      id: 'bank-statement',
      label: 'Bank statement · Loan underwriting',
      summary: 'Assess income and risk signals for lending.',
      schema: {
        name: 'Bank statement – Underwriting',
        fields: [
          { name: 'accountHolderName', type: 'string', description: 'Account holder name', required: true, severity: 'critical' },
          { name: 'accountNumber', type: 'string', description: 'Bank account number', required: true, pattern: '^[0-9Xx* ]{6,20}$', severity: 'high' },
          { name: 'ifscCode', type: 'string', description: 'Branch IFSC code', pattern: formatPattern('ifsc'), severity: 'medium' },
          { name: 'statementStartDate', type: 'date', description: 'Statement period start', required: true, severity: 'high' },
          { name: 'statementEndDate', type: 'date', description: 'Statement period end', required: true, severity: 'high' },
          { name: 'closingBalance', type: 'number', description: 'Closing balance', severity: 'medium' },
          { name: 'averageMonthlyBalance', type: 'number', description: 'Average monthly balance', min: 10000, severity: 'medium' },
        ],
        crossChecks: [{ left: 'statementEndDate', op: '>', right: 'statementStartDate', severity: 'high' }],
        aiCheck:
          'Flag bounced cheques or returned payments, large unexplained cash deposits, salary credits that stop, overdrafts, and repayments to other lenders.',
        failOn: 'high',
      },
    },
    {
      id: 'contract',
      label: 'Contract · Legal review',
      summary: 'Check key terms and risky clauses before signing.',
      schema: {
        name: 'Contract – Legal review',
        fields: [
          { name: 'parties', type: 'string[]', description: 'Contracting parties', required: true, severity: 'critical' },
          { name: 'effectiveDate', type: 'date', description: 'Effective / start date', required: true, severity: 'high' },
          { name: 'expirationDate', type: 'date', description: 'End or expiry date', severity: 'medium' },
          { name: 'contractValue', type: 'number', description: 'Total contract value', min: 0, severity: 'medium' },
          { name: 'governingLaw', type: 'string', description: 'Governing law / jurisdiction', required: true, severity: 'medium' },
          { name: 'noticePeriodDays', type: 'number', description: 'Termination notice period in days', min: 30, max: 180, severity: 'medium' },
        ],
        crossChecks: [{ left: 'expirationDate', op: '>', right: 'effectiveDate', severity: 'high' }],
        textMustContain: ['signature'],
        textMustNotContain: ['[insert', 'TBD'],
        aiCheck:
          'Identify risky clauses: unlimited liability, one-sided termination, auto-renewal without notice, missing confidentiality or data-protection terms, unusual indemnities.',
        failOn: 'high',
      },
    },
    {
      id: 'resume',
      label: 'Resume · HR screening',
      summary: 'Screen candidates against role requirements.',
      schema: {
        name: 'Resume – Screening',
        fields: [
          { name: 'fullName', type: 'string', description: 'Candidate full name', required: true, severity: 'high' },
          { name: 'email', type: 'string', description: 'Email address', required: true, pattern: formatPattern('email'), severity: 'high' },
          { name: 'phone', type: 'string', description: 'Phone number', pattern: formatPattern('phone'), severity: 'medium' },
          { name: 'totalExperienceYears', type: 'number', description: 'Total years of professional experience', min: 2, severity: 'medium' },
          { name: 'skills', type: 'string[]', description: 'Technical skills', required: true, severity: 'medium' },
          { name: 'highestEducation', type: 'string', description: 'Highest degree obtained', severity: 'low' },
        ],
        aiCheck: 'Flag employment gaps over 6 months, overlapping job dates, inconsistent titles, and claims without supporting detail.',
        failOn: 'high',
      },
    },
    {
      id: 'insurance-claim',
      label: 'Insurance claim · Claims processing',
      summary: 'Validate claims and surface fraud indicators.',
      schema: {
        name: 'Insurance claim – Review',
        fields: [
          { name: 'policyNumber', type: 'string', description: 'Policy number', required: true, severity: 'critical' },
          { name: 'claimantName', type: 'string', description: 'Name of the claimant', required: true, severity: 'high' },
          { name: 'incidentDate', type: 'date', description: 'Date of incident / loss', required: true, notAfter: today, severity: 'high' },
          { name: 'claimDate', type: 'date', description: 'Date the claim was filed', required: true, severity: 'high' },
          { name: 'claimAmount', type: 'number', description: 'Amount claimed', required: true, min: 0, max: 500000, severity: 'high' },
          { name: 'incidentDescription', type: 'string', description: 'What happened', required: true, severity: 'medium' },
        ],
        crossChecks: [{ left: 'claimDate', op: '>=', right: 'incidentDate', severity: 'high' }],
        aiCheck:
          'Flag fraud indicators: late filing, inconsistent descriptions or dates, inflated or round-number amounts, and missing supporting documents.',
        failOn: 'high',
      },
    },
    {
      id: 'purchase-order',
      label: 'Purchase order · Procurement',
      summary: 'Confirm POs are complete and approved.',
      schema: {
        name: 'Purchase order – Compliance',
        fields: [
          { name: 'poNumber', type: 'string', description: 'Purchase order number', required: true, severity: 'critical' },
          { name: 'vendorName', type: 'string', description: 'Vendor name', required: true, severity: 'high' },
          { name: 'orderDate', type: 'date', description: 'Order date', required: true, severity: 'high' },
          { name: 'deliveryDate', type: 'date', description: 'Expected delivery date', severity: 'medium' },
          { name: 'currency', type: 'string', description: 'Currency code', allowedValues: ['INR', 'USD', 'EUR', 'GBP'], severity: 'medium' },
          { name: 'totalAmount', type: 'number', description: 'Order total', required: true, min: 0, severity: 'high' },
          {
            name: 'approvedBy',
            type: 'string',
            description: 'Name of the approver',
            required: true,
            severity: 'high',
            when: { field: 'totalAmount', op: '>', value: 50000 },
          },
        ],
        crossChecks: [{ left: 'deliveryDate', op: '>=', right: 'orderDate', severity: 'medium' }],
        aiCheck: 'Check line items add up to the total. Flag missing approvals, unusual quantities or unit prices, and unclear delivery terms.',
        failOn: 'high',
      },
    },
  ];
  return presets.sort((a, b) => {
    const ai = PRESET_ORDER.indexOf(a.id);
    const bi = PRESET_ORDER.indexOf(b.id);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
}

export const BLANK_SCHEMA: AuditSchema = {
  name: 'Custom audit',
  fields: [{ name: '', type: 'string', required: true, severity: 'high' }],
  crossChecks: [],
  textMustContain: [],
  textMustNotContain: [],
  aiCheck: '',
  failOn: 'high',
};

/* ---------- schema ⇄ engine config ---------- */

function toFieldId(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('$') || /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(trimmed)) return trimmed;
  const words = trimmed.match(/[A-Za-z0-9]+/g) ?? ['field'];
  const camel = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase()))
    .join('')
    .slice(0, 50);
  return /^[A-Za-z_]/.test(camel) ? camel : `field${camel}`;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function unescapeRegex(pattern: string): string {
  return pattern.replace(/\\([.*+?^${}()|[\]\\])/g, '$1');
}

function conditionToEngine(c: SchemaCondition, resolve: (name: string) => string) {
  const field = resolve(c.field);
  if (c.op === 'exists') return { field, operator: 'exists' as const };
  if (c.op === 'missing') return { field, operator: 'not_exists' as const };
  return { field, operator: SYMBOL_TO_OP[c.op], value: c.value ?? '' };
}

function conditionFromEngine(raw: unknown): SchemaCondition | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as { field?: string; operator?: string; value?: string | number | boolean };
  if (!c.field || !c.operator) return undefined;
  if (c.operator === 'exists') return { field: c.field, op: 'exists' };
  if (c.operator === 'not_exists') return { field: c.field, op: 'missing' };
  const op = OP_TO_SYMBOL[c.operator];
  return op ? { field: c.field, op, ...(c.value !== undefined ? { value: c.value } : {}) } : undefined;
}

/** Converts the audit schema into an engine config, validating everything the engine would reject. */
export function schemaToConfig(schema: AuditSchema): { config?: AuditConfigInput; error?: string } {
  const fields = schema.fields ?? [];
  const extractionSchema: AuditConfigInput['extractionSchema'] = [];
  const rules: AuditConfigInput['rules'] = [];
  const known = new Map<string, string>();

  for (const [i, field] of fields.entries()) {
    if (!field.name?.trim()) return { error: `Field ${i + 1}: enter a name.` };
    const id = toFieldId(field.name);
    if (known.has(field.name.trim()) || [...known.values()].includes(id)) return { error: `Field "${field.name}" is listed twice.` };
    known.set(field.name.trim(), id);
  }

  const resolve = (name: string): string => {
    const trimmed = name.trim();
    if (trimmed.startsWith('$')) return trimmed;
    return known.get(trimmed) ?? [...known.values()].find((v) => v === trimmed) ?? toFieldId(trimmed);
  };
  const isKnown = (name: string) => name.trim().startsWith('$') || [...known.values()].includes(resolve(name));

  for (const field of fields) {
    const id = resolve(field.name);
    const label = field.name.trim();
    const severity = field.severity ?? 'high';
    const type = field.type ?? 'string';
    if (field.when && !isKnown(field.when.field)) return { error: `"${label}": condition field "${field.when.field}" is not defined.` };
    const when = field.when ? { when: conditionToEngine(field.when, resolve) } : {};
    const ruleId = (suffix: string) => `${id.slice(0, 50)}_${suffix}`;

    extractionSchema.push({
      name: id,
      type,
      description: field.description?.trim() || label,
      ...(field.required && !field.when ? { required: true } : {}),
    });

    if (field.required) {
      rules.push({ id: ruleId('required'), type: 'required_field', name: `${label} is present`, severity, field: id, ...when });
    }
    if (type === 'number' && (field.min !== undefined || field.max !== undefined)) {
      if (field.min !== undefined && field.max !== undefined && field.min > field.max) return { error: `"${label}": min is greater than max.` };
      const range = field.min !== undefined && field.max !== undefined ? `${field.min}–${field.max}` : field.min !== undefined ? `≥ ${field.min}` : `≤ ${field.max}`;
      rules.push({
        id: ruleId('range'),
        type: 'numeric_range',
        name: `${label} ${range}`,
        severity,
        field: id,
        ...(field.min !== undefined ? { min: field.min } : {}),
        ...(field.max !== undefined ? { max: field.max } : {}),
        ...when,
      });
    }
    if (type === 'date' && (field.notBefore || field.notAfter)) {
      if (field.notBefore && field.notAfter && field.notBefore > field.notAfter) return { error: `"${label}": start date is after end date.` };
      rules.push({
        id: ruleId('dates'),
        type: 'date_range',
        name: `${label} ${field.notBefore ? `from ${field.notBefore}` : ''}${field.notBefore && field.notAfter ? ' ' : ''}${field.notAfter ? `until ${field.notAfter}` : ''}`,
        severity,
        field: id,
        ...(field.notBefore ? { notBefore: field.notBefore } : {}),
        ...(field.notAfter ? { notAfter: field.notAfter } : {}),
        ...when,
      });
    }
    const allowed = (field.allowedValues ?? []).map((v) => v.trim()).filter(Boolean);
    if ((type === 'string' || type === 'string[]') && (field.pattern || allowed.length)) {
      if (field.pattern) {
        try {
          new RegExp(field.pattern);
        } catch {
          return { error: `"${label}": format pattern is not a valid regular expression.` };
        }
      }
      const preset = FORMATS.find((f) => f.pattern === field.pattern);
      rules.push({
        id: ruleId('format'),
        type: 'field_format',
        name: allowed.length ? `${label} is one of: ${allowed.join(', ')}`.slice(0, 120) : `${label} is a valid ${preset?.label ?? 'format'}`,
        severity,
        field: id,
        ...(field.pattern ? { pattern: field.pattern, flags: 'i' } : {}),
        ...(allowed.length ? { allowedValues: allowed } : {}),
        ...when,
      });
    }
  }

  for (const [i, check] of (schema.crossChecks ?? []).entries()) {
    const label = `Cross-check ${i + 1}`;
    if (!check.left?.trim() || !check.right?.trim()) return { error: `${label}: choose both fields.` };
    for (const name of [check.left, check.right, check.when?.field].filter((n): n is string => Boolean(n))) {
      if (!isKnown(name)) return { error: `${label}: field "${name}" is not defined in Fields.` };
    }
    if (!SYMBOL_TO_OP[check.op]) return { error: `${label}: unknown operator "${check.op}".` };
    rules.push({
      id: `cross_${i + 1}`,
      type: 'cross_field',
      name: `${check.left} ${check.op} ${check.right}`,
      severity: check.severity ?? 'high',
      left: resolve(check.left),
      operator: SYMBOL_TO_OP[check.op],
      right: resolve(check.right),
      ...(check.tolerance ? { tolerance: check.tolerance } : {}),
      ...(check.when ? { when: conditionToEngine(check.when, resolve) } : {}),
    });
  }

  (schema.textMustContain ?? []).map((t) => t.trim()).filter(Boolean).forEach((text, i) => {
    rules.push({ id: `contains_${i + 1}`, type: 'text_pattern', name: `Mentions “${text}”`, severity: 'high', pattern: escapeRegex(text), flags: 'i', mustMatch: true });
  });
  (schema.textMustNotContain ?? []).map((t) => t.trim()).filter(Boolean).forEach((text, i) => {
    rules.push({ id: `excludes_${i + 1}`, type: 'text_pattern', name: `Does not mention “${text}”`, severity: 'medium', pattern: escapeRegex(text), flags: 'i', mustMatch: false });
  });

  if (schema.aiCheck?.trim()) {
    rules.push({ id: 'ai_review', type: 'ai_anomaly', name: 'AI review', instructions: schema.aiCheck.trim(), minSeverity: 'medium' });
  }

  if (!rules.length) {
    if (!extractionSchema.length) return { error: 'Add at least one field or check.' };
    rules.push({
      id: 'all_fields',
      type: 'completeness',
      name: 'All fields extracted',
      severity: 'medium',
      fields: extractionSchema.map((f) => f.name),
      minRatio: 1,
    });
  }

  return {
    config: {
      name: schema.name?.trim() || 'Custom audit',
      description: `${extractionSchema.length} fields · ${rules.length} checks`,
      extractionSchema,
      rules,
      thresholds: { failOnSeverity: schema.failOn ?? 'high' },
      dateOrder: schema.dateOrder ?? 'auto',
    },
  };
}

/** Rebuilds an editable schema from a saved config. Returns null when the config uses rules the schema cannot express. */
export function configToSchema(config: AuditConfigInput): AuditSchema | null {
  const fields = new Map<string, SchemaField>(
    config.extractionSchema.map((f) => [
      f.name,
      { name: f.name, type: f.type, ...(f.description && f.description !== f.name ? { description: f.description } : {}) },
    ]),
  );
  const schema: AuditSchema = {
    name: config.name,
    fields: [],
    crossChecks: [],
    textMustContain: [],
    textMustNotContain: [],
    aiCheck: '',
    failOn: config.thresholds.failOnSeverity,
    dateOrder: config.dateOrder ?? 'auto',
  };

  for (const rule of config.rules) {
    const when = conditionFromEngine(rule.when);
    if (rule.when && !when) return null;
    const target = typeof rule.field === 'string' ? fields.get(rule.field) : undefined;
    const attach = (patch: Partial<SchemaField>) => {
      if (!target) return false;
      if (when && target.when && JSON.stringify(when) !== JSON.stringify(target.when)) return false;
      Object.assign(target, patch, { severity: (rule.severity as AuditSeverity) ?? target.severity }, when ? { when } : {});
      return true;
    };

    switch (rule.type) {
      case 'required_field':
        if (!attach({ required: true })) return null;
        break;
      case 'numeric_range':
        if (!attach({ ...(rule.min !== undefined ? { min: Number(rule.min) } : {}), ...(rule.max !== undefined ? { max: Number(rule.max) } : {}) })) return null;
        break;
      case 'date_range':
        if (
          !attach({
            ...(typeof rule.notBefore === 'string' ? { notBefore: rule.notBefore } : {}),
            ...(typeof rule.notAfter === 'string' ? { notAfter: rule.notAfter } : {}),
          })
        )
          return null;
        break;
      case 'field_format':
        if (
          !attach({
            ...(typeof rule.pattern === 'string' ? { pattern: rule.pattern } : {}),
            ...(Array.isArray(rule.allowedValues) ? { allowedValues: rule.allowedValues.map(String) } : {}),
          })
        )
          return null;
        break;
      case 'cross_field': {
        const op = OP_TO_SYMBOL[String(rule.operator)];
        if (!op) return null;
        schema.crossChecks!.push({
          left: String(rule.left),
          op,
          right: String(rule.right),
          ...(typeof rule.tolerance === 'number' ? { tolerance: rule.tolerance } : {}),
          severity: (rule.severity as AuditSeverity) ?? 'high',
          ...(when ? { when } : {}),
        });
        break;
      }
      case 'text_pattern':
        if (when || typeof rule.pattern !== 'string') return null;
        (rule.mustMatch ? schema.textMustContain! : schema.textMustNotContain!).push(unescapeRegex(rule.pattern));
        break;
      case 'ai_anomaly':
        if (when) return null;
        schema.aiCheck = [schema.aiCheck, String(rule.instructions ?? '')].filter(Boolean).join(' ');
        break;
      case 'completeness':
        if (rule.id !== 'all_fields') return null;
        break;
      default:
        return null;
    }
  }

  schema.fields = [...fields.values()];
  return schema;
}

/* ---------- visual editor ---------- */

const cell =
  'w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-[13px] text-ink-strong placeholder:text-ink-ghost hover:border-surface-line focus:border-brand focus:bg-white focus:outline-none';
const ROW =
  'grid grid-cols-[36px_minmax(150px,1.2fr)_100px_minmax(180px,1.8fr)_minmax(130px,0.9fr)_minmax(130px,1fr)_104px_64px_32px] items-center gap-x-1';
const textField =
  'w-full rounded-lg border border-surface-line bg-white px-3 py-2 text-[13px] text-ink-strong placeholder:text-ink-ghost focus:border-brand focus:outline-none';

const SEVERITY_TONE: Record<AuditSeverity, string> = {
  critical: 'bg-notion-red-bg text-notion-red-fg',
  high: 'bg-notion-red-bg text-notion-red-fg',
  medium: 'bg-notion-yellow-bg text-[#89632a]',
  low: 'bg-notion-green-bg text-notion-green-fg',
  info: 'bg-notion-gray-bg text-notion-gray-fg',
};

function numberOrUndefined(value: string): number | undefined {
  return value.trim() === '' || !Number.isFinite(Number(value)) ? undefined : Number(value);
}

function SeverityPill({ value, onChange }: { value: AuditSeverity; onChange: (value: AuditSeverity) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as AuditSeverity)}
      title="Severity if this check fails"
      className={`w-full cursor-pointer rounded-md border-0 px-2 py-1.5 text-[13px] font-medium focus:outline-none focus:ring-2 focus:ring-brand/30 ${SEVERITY_TONE[value]}`}
    >
      {SEVERITIES.map((s) => (
        <option key={s} value={s}>
          {s[0]!.toUpperCase() + s.slice(1)}
        </option>
      ))}
    </select>
  );
}

/** Fills the Format and Allowed values columns. Numbers use them for min/max, dates for from/until. */
function ValidationCells({ field, onChange }: { field: SchemaField; onChange: (patch: Partial<SchemaField>) => void }) {
  const type = field.type ?? 'string';
  if (type === 'number') {
    return (
      <>
        <input type="number" value={field.min ?? ''} placeholder="Min value" title="Minimum allowed value" onChange={(e) => onChange({ min: numberOrUndefined(e.target.value) })} className={cell} />
        <input type="number" value={field.max ?? ''} placeholder="Max value" title="Maximum allowed value" onChange={(e) => onChange({ max: numberOrUndefined(e.target.value) })} className={cell} />
      </>
    );
  }
  if (type === 'date') {
    return (
      <>
        <input type="date" value={field.notBefore ?? ''} aria-label="From date" title="Not before (earliest allowed date)" onChange={(e) => onChange({ notBefore: e.target.value || undefined })} className={cell} />
        <input type="date" value={field.notAfter ?? ''} aria-label="Until date" title="Not after (latest allowed date)" onChange={(e) => onChange({ notAfter: e.target.value || undefined })} className={cell} />
      </>
    );
  }
  if (type === 'boolean') {
    return (
      <>
        <span className="px-2 text-[13px] text-ink-ghost">—</span>
        <span className="px-2 text-[13px] text-ink-ghost">—</span>
      </>
    );
  }

  const preset = FORMATS.find((f) => f.pattern === field.pattern);
  const formatId = !field.pattern ? '' : preset ? preset.id : 'custom';
  const allowedPlaceholder = preset ? preset.example : formatId === 'custom' ? 'Optional: exact allowed values' : 'e.g. INR, USD, EUR';
  return (
    <>
      <div className="min-w-0">
        <select
          value={formatId}
          onChange={(e) => {
            const id = e.target.value;
            onChange({
              pattern: id === '' ? undefined : id === 'custom' ? field.pattern || '^.+$' : formatPattern(id),
              allowedValues: undefined,
            });
          }}
          className={cell}
          title="Value format"
        >
          <option value="">Any format</option>
          {FORMATS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
          <option value="custom">Custom regex…</option>
        </select>
        {formatId === 'custom' ? (
          <input value={field.pattern ?? ''} placeholder="regex" onChange={(e) => onChange({ pattern: e.target.value })} className={`${cell} font-mono text-xs`} />
        ) : null}
      </div>
      <input
        key={`${formatId}-${(field.allowedValues ?? []).join('|')}`}
        defaultValue={(field.allowedValues ?? []).join(', ')}
        placeholder={allowedPlaceholder}
        title="Comma-separated list of allowed values"
        onBlur={(e) => {
          const values = e.target.value.split(',').map((v) => v.trim()).filter(Boolean);
          onChange({ allowedValues: values.length ? values : undefined });
        }}
        className={cell}
      />
    </>
  );
}

export function SchemaFormEditor({ schema, onChange }: { schema: AuditSchema; onChange: (next: AuditSchema) => void }) {
  const fields = schema.fields ?? [];

  const setField = (index: number, patch: Partial<SchemaField>) =>
    onChange({ ...schema, fields: fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  const list = (key: 'textMustContain' | 'textMustNotContain', value: string) =>
    onChange({ ...schema, [key]: value.split(',').map((v) => v.trim()).filter(Boolean) });

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-xl border border-[#d9dcf3] bg-white">
        <div className="overflow-x-auto">
          <div className="min-w-[960px]">
            <div className={`${ROW} border-b border-[#d9dcf3] bg-[#eef0fb] px-2 py-2 text-xs font-semibold text-ink-strong`}>
              <span className="pl-2">#</span>
              <span className="px-2">Field name</span>
              <span className="px-2">Type</span>
              <span className="px-2">Hint for AI</span>
              <span className="px-2">Format</span>
              <span className="px-2">Allowed values</span>
              <span className="px-2">Severity</span>
              <span className="text-center">Required</span>
              <span />
            </div>

            {fields.map((field, index) => (
              <div key={index} className={`${ROW} border-b border-surface-line px-2 py-1 transition hover:bg-surface-soft`}>
                <span className="pl-2 text-[13px] font-semibold text-brand">{index + 1}</span>
                <input
                  value={field.name}
                  placeholder="e.g. invoiceNumber"
                  title="Used in the report and JSON export. Spaces are converted to camelCase on save (e.g. Invoice number becomes invoiceNumber)."
                  aria-label="Field name"
                  onChange={(e) => setField(index, { name: e.target.value })}
                  className={`${cell} font-mono text-brand`}
                />
                <select
                  value={field.type ?? 'string'}
                  aria-label="Type"
                  onChange={(e) =>
                    setField(index, {
                      type: e.target.value as FieldType,
                      min: undefined,
                      max: undefined,
                      notBefore: undefined,
                      notAfter: undefined,
                      pattern: undefined,
                      allowedValues: undefined,
                    })
                  }
                  className={cell}
                >
                  {FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t === 'string[]' ? 'list' : t}
                    </option>
                  ))}
                </select>
                <input
                  value={field.description ?? ''}
                  placeholder="e.g. Invoice number printed at the top"
                  title="Tells the AI what this field means and where to find it"
                  aria-label="Hint for AI"
                  onChange={(e) => setField(index, { description: e.target.value })}
                  className={cell}
                />
                <ValidationCells field={field} onChange={(patch) => setField(index, patch)} />
                <SeverityPill value={field.severity ?? 'high'} onChange={(severity) => setField(index, { severity })} />
                <span className="flex justify-center">
                  <input
                    type="checkbox"
                    aria-label="Required"
                    checked={Boolean(field.required)}
                    onChange={(e) => setField(index, { required: e.target.checked })}
                    className="h-4 w-4 cursor-pointer accent-[#2383e2]"
                  />
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ ...schema, fields: fields.filter((_, i) => i !== index) })}
                  className="text-base leading-none text-notion-red-fg/70 hover:text-notion-red-fg"
                  title="Remove field"
                >
                  ×
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() => onChange({ ...schema, fields: [...fields, { name: '', type: 'string', required: true, severity: 'high' }] })}
              className="w-full px-4 py-2.5 text-left text-[13px] font-semibold text-brand transition hover:bg-brand-soft/40"
            >
              + Add field
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-notion-green-fg/30 bg-white">
        <p className="border-b border-notion-green-fg/20 bg-notion-green-bg px-4 py-2 text-xs font-semibold text-ink-strong">Document checks</p>
        <div className="space-y-2 p-3">
          <label className="grid items-center gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
            <span className="text-[13px] font-medium text-notion-green-fg">✓ Must mention</span>
            <input
              defaultValue={(schema.textMustContain ?? []).join(', ')}
              key={`must-${(schema.textMustContain ?? []).join('|')}`}
              placeholder="Comma-separated terms"
              onBlur={(e) => list('textMustContain', e.target.value)}
              className={textField}
            />
          </label>
          <label className="grid items-center gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
            <span className="text-[13px] font-medium text-notion-red-fg">✕ Must not mention</span>
            <input
              defaultValue={(schema.textMustNotContain ?? []).join(', ')}
              key={`mustnot-${(schema.textMustNotContain ?? []).join('|')}`}
              placeholder="Comma-separated terms"
              onBlur={(e) => list('textMustNotContain', e.target.value)}
              className={textField}
            />
          </label>
          <label className="grid items-start gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
            <span className="pt-2 text-[13px] font-medium text-notion-purple-fg">✦ AI review</span>
            <textarea
              value={schema.aiCheck ?? ''}
              rows={3}
              placeholder="Optional: describe risks or anomalies to look for"
              onChange={(e) => onChange({ ...schema, aiCheck: e.target.value })}
              className={`${textField} resize-y`}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
