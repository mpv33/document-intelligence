export type ProcessingStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'partial'
  | 'failed';

export type StageStatus = 'pending' | 'running' | 'completed' | 'skipped' | 'failed';

export type EvidenceSource =
  | 'embedded-text'
  | 'ocr'
  | 'metadata'
  | 'layout'
  | 'table'
  | 'image';

export type SupportedMimeType =
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/tiff'
  | 'image/gif';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SourceLocation {
  pageNumber?: number;
  blockId?: string;
  tableId?: string;
  bbox?: BoundingBox;
  charStart?: number;
  charEnd?: number;
}

export interface EvidenceRef {
  id: string;
  documentId: string;
  source: EvidenceSource;
  location: SourceLocation;
  text?: string;
  confidence?: number;
}

export interface ProcessingWarning {
  code: string;
  message: string;
  stage: string;
  pageNumber?: number;
}

export interface ProcessingError {
  code: string;
  message: string;
  stage: string;
  recoverable: boolean;
  pageNumber?: number;
}

export interface StageResult {
  name: string;
  status: StageStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  message?: string;
}

export interface DocumentMetadata {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  creator?: string;
  producer?: string;
  createdAt?: string;
  modifiedAt?: string;
  pageCount: number;
  language?: string;
  format?: string;
  extra?: Record<string, unknown>;
}

export interface TextItem {
  text: string;
  bbox?: BoundingBox;
  fontSize?: number;
  fontName?: string;
}

export interface LayoutBlock {
  id: string;
  type: 'heading' | 'paragraph' | 'list' | 'table' | 'image' | 'header' | 'footer' | 'unknown';
  text: string;
  bbox?: BoundingBox;
  evidenceId?: string;
}

export interface TableCell {
  row: number;
  column: number;
  text: string;
  bbox?: BoundingBox;
}

export interface ExtractedTable {
  id: string;
  pageNumber: number;
  rows: number;
  columns: number;
  cells: TableCell[];
  evidenceId?: string;
}

export interface NormalizedPage {
  pageNumber: number;
  width?: number;
  height?: number;
  text: string;
  isScanned: boolean;
  ocrApplied: boolean;
  blocks: LayoutBlock[];
  tables: ExtractedTable[];
  evidenceIds: string[];
}

export interface DocumentSource {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
}

export interface NormalizedDocument {
  id: string;
  source: DocumentSource;
  status: ProcessingStatus;
  metadata: DocumentMetadata;
  pages: NormalizedPage[];
  text: string;
  tables: ExtractedTable[];
  evidence: EvidenceRef[];
  warnings: ProcessingWarning[];
  errors: ProcessingError[];
  processing: {
    stages: StageResult[];
    startedAt: string;
    completedAt?: string;
    durationMs?: number;
  };
}

export interface IngestedFile {
  buffer: Buffer;
  filename: string;
  declaredMimeType?: string;
}

export interface FileValidationConfig {
  maxSizeBytes: number;
  allowedMimeTypes: SupportedMimeType[];
}

export interface DetectedFileType {
  mimeType: string;
  extension?: string;
  supported: boolean;
}

export interface ParsedPage {
  pageNumber: number;
  width?: number;
  height?: number;
  text: string;
  items: TextItem[];
  isScannedHint: boolean;
  imageBuffer?: Buffer;
}

export interface ParsedDocument {
  mimeType: string;
  metadata: DocumentMetadata;
  pages: ParsedPage[];
  rawTables?: Array<{
    pageNumber: number;
    rows: string[][];
  }>;
  warnings: ProcessingWarning[];
}

export interface OcrResult {
  text: string;
  confidence: number;
  items: TextItem[];
}

export interface DocumentEngineConfig {
  maxSizeBytes: number;
  allowedMimeTypes: SupportedMimeType[];
  scannedTextThreshold: number;
  ocrEnabled: boolean;
  ocrLanguage: string;
}

export interface ProcessDocumentInput {
  file: IngestedFile;
  documentId?: string;
}

export const DEFAULT_ALLOWED_MIME_TYPES: SupportedMimeType[] = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/tiff',
  'image/gif',
];

export const DEFAULT_ENGINE_CONFIG: DocumentEngineConfig = {
  maxSizeBytes: 5 * 1024 * 1024,
  allowedMimeTypes: DEFAULT_ALLOWED_MIME_TYPES,
  scannedTextThreshold: 24,
  ocrEnabled: true,
  ocrLanguage: 'eng',
};

export interface DocumentRecord {
  id: string;
  orgId?: string;
  /** User who uploaded the document, when uploaded from a signed-in session. */
  uploadedBy?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  checksum?: string;
  status: ProcessingStatus;
  createdAt: string;
  updatedAt: string;
  result?: NormalizedDocument;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type AiOperation =
  | 'classify'
  | 'extract'
  | 'summarize'
  | 'qa'
  | 'compare'
  | 'analyze'
  | 'field_interpret'
  | 'field_answer'
  | 'audit_plan'
  | 'audit_evaluate'
  | 'suggest';

export type AiStatementKind = 'fact' | 'inference';

export interface AiUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AiExecutionMetadata {
  executionId: string;
  operation: AiOperation;
  provider: string;
  model: string;
  promptName: string;
  promptVersion: string;
  durationMs: number;
  attempts: number;
  usage?: AiUsage;
  createdAt: string;
}

export interface AiStatement {
  text: string;
  kind: AiStatementKind;
  confidence?: number;
  evidenceIds: string[];
}

export interface ClassificationResult {
  label: string;
  confidence: number;
  reasoning: string;
  categories: Array<{ label: string; confidence: number }>;
  evidenceIds: string[];
}

export type ExtractionFieldType = 'string' | 'number' | 'boolean' | 'date' | 'string[]';

export interface ExtractionFieldSchema {
  name: string;
  type: ExtractionFieldType;
  description?: string;
  required?: boolean;
}

export interface ExtractedFieldValue {
  value: unknown;
  kind: AiStatementKind;
  confidence: number;
  evidenceIds: string[];
}

export interface ExtractionResult {
  fields: Record<string, ExtractedFieldValue>;
  missingRequired: string[];
}

export interface SummaryResult {
  summary: string;
  keyPoints: AiStatement[];
}

export interface QaResult {
  answer: string;
  grounded: boolean;
  statements: AiStatement[];
  evidenceIds: string[];
}

export interface ComparisonResult {
  summary: string;
  similarities: AiStatement[];
  differences: AiStatement[];
  documentIds: string[];
}

export type AnalysisSeverity = 'info' | 'low' | 'medium' | 'high';

export interface AnalysisFinding {
  title: string;
  detail: string;
  kind: AiStatementKind;
  severity: AnalysisSeverity;
  evidenceIds: string[];
}

export interface AnalysisResult {
  overview: string;
  findings: AnalysisFinding[];
}

export interface AiResult<T> {
  data: T;
  execution: AiExecutionMetadata;
}

export interface AiExecutionRecord {
  id: string;
  documentIds: string[];
  operation: AiOperation;
  provider: string;
  model: string;
  promptName: string;
  promptVersion: string;
  status: 'succeeded' | 'failed';
  durationMs: number;
  attempts: number;
  usage?: AiUsage;
  error?: { code: string; message: string };
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Custom fields by prompt
// ---------------------------------------------------------------------------

export type PromptFieldType = 'string' | 'number' | 'boolean' | 'date' | 'string[]';

export interface PromptField {
  name: string;
  type: PromptFieldType;
  description: string;
}

export type FieldReviewStatus = 'approved' | 'edited' | 'rejected';

export interface FieldValueReview {
  status: FieldReviewStatus;
  /** Present when status is 'edited': the reviewer-corrected value. */
  editedValue?: string | number | boolean | string[] | null;
  reviewedBy?: string;
  note?: string;
  reviewedAt: string;
}

export interface PromptFieldValue {
  value: string | number | boolean | string[] | null;
  /** Model confidence score between 0 and 1 when a value is found. */
  confidence?: number;
  evidenceIds: string[];
  /** Present when value is null: why the value could not be answered from the document. */
  reason?: string;
  /** Human-in-the-loop approval record when reviewed. */
  review?: FieldValueReview;
}

export interface FieldRun {
  id: string;
  documentId: string;
  orgId?: string;
  createdBy?: string;
  prompt: string;
  fields: PromptField[];
  values: Record<string, PromptFieldValue>;
  provider: string;
  model: string;
  promptVersion: string;
  /** True when the extracted JSON was too large and only the most relevant parts were sent. */
  contextTrimmed: boolean;
  durationMs: number;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// AI-powered audit
// ---------------------------------------------------------------------------

export type AiAuditCheckResult = 'passed' | 'failed' | 'not_applicable';
export type AiAuditSeverity = 'low' | 'medium' | 'high' | 'critical';
export type AiAuditOutcome = 'passed' | 'needs_review' | 'failed';
export type AiAuditCompareOperator = 'eq' | 'gt' | 'gte' | 'lt' | 'lte';

/**
 * A check whose result is computed by code: the LLM only extracts the named
 * values, and the sums or dates are compared deterministically.
 */
export interface AiAuditComparison {
  valueType: 'number' | 'date';
  /** Field names summed (numbers) or a single field (dates) on each side. */
  left: string[];
  operator: AiAuditCompareOperator;
  right: string[];
}

export interface AiAuditCheck {
  id: string;
  description: string;
  severity: AiAuditSeverity;
  kind: 'judgement' | 'compare';
  comparison?: AiAuditComparison;
}

export interface AiAuditFindingReview {
  status: 'accepted' | 'dismissed';
  note?: string;
  reviewedBy?: string;
  reviewedAt: string;
}

export interface AiAuditFinding {
  id: string;
  checkId: string;
  description: string;
  severity: AiAuditSeverity;
  result: AiAuditCheckResult;
  explanation: string;
  evidenceIds: string[];
  /** Values used by a code-computed comparison. */
  computed?: {
    values: Record<string, string | number | null>;
    left: string | number | null;
    right: string | number | null;
  };
  review?: AiAuditFindingReview;
}

export interface AiAuditRun {
  id: string;
  documentId: string;
  orgId?: string;
  createdBy?: string;
  instructions: string;
  templateId?: string;
  checks: AiAuditCheck[];
  findings: AiAuditFinding[];
  outcome: AiAuditOutcome;
  summary: string;
  provider: string;
  model: string;
  promptVersion: string;
  contextTrimmed: boolean;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiAuditTemplate {
  id: string;
  name: string;
  description: string;
  instructions: string;
}

export interface DocumentSuggestions {
  documentId: string;
  documentType: string;
  fieldsPlaceholder: string;
  fieldsSuggestions: string[];
  auditPlaceholder: string;
  auditSuggestions: string[];
  provider: string;
  model: string;
  generatedAt: string;
}

export interface SavedPrompt {
  id: string;
  orgId?: string;
  kind: 'fields' | 'audit';
  name: string;
  text: string;
  createdBy?: string;
  createdAt: string;
}

export type AuditSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type AuditComparisonOperator = 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte';

export type AuditRuleType =
  | 'required_field'
  | 'completeness'
  | 'cross_field'
  | 'numeric_range'
  | 'date_range'
  | 'text_pattern'
  | 'field_format'
  | 'ai_anomaly';

/**
 * Field references are extracted field names (from the config's `extractionSchema`) or
 * built-in document facts prefixed with `$`, e.g. `$pageCount`.
 */
export interface AuditCondition {
  field: string;
  operator: AuditComparisonOperator | 'exists' | 'not_exists';
  value?: string | number | boolean;
}

interface AuditRuleBase {
  id: string;
  name: string;
  description?: string;
  enabled?: boolean;
  /** Rule runs only when this condition holds; otherwise it is skipped. */
  when?: AuditCondition;
  /** Assigned by the platform; bumped whenever the rule's definition changes. */
  version?: number;
}

export interface RequiredFieldRule extends AuditRuleBase {
  type: 'required_field';
  severity: AuditSeverity;
  field: string;
}

export interface CompletenessRule extends AuditRuleBase {
  type: 'completeness';
  severity: AuditSeverity;
  fields: string[];
  /** Minimum share of `fields` that must be present, 0–1. */
  minRatio: number;
}

export interface CrossFieldRule extends AuditRuleBase {
  type: 'cross_field';
  severity: AuditSeverity;
  left: string;
  operator: AuditComparisonOperator;
  right: string;
  /** Allowed absolute difference for numeric comparisons. */
  tolerance?: number;
}

export interface NumericRangeRule extends AuditRuleBase {
  type: 'numeric_range';
  severity: AuditSeverity;
  field: string;
  min?: number;
  max?: number;
}

export interface DateRangeRule extends AuditRuleBase {
  type: 'date_range';
  severity: AuditSeverity;
  field: string;
  /** ISO date (YYYY-MM-DD). */
  notBefore?: string;
  notAfter?: string;
}

export interface TextPatternRule extends AuditRuleBase {
  type: 'text_pattern';
  severity: AuditSeverity;
  pattern: string;
  flags?: string;
  /** true: the document must contain the pattern. false: it must not. */
  mustMatch: boolean;
}

/** Validates one field's value against a regex and/or a list of allowed values (case-insensitive). */
export interface FieldFormatRule extends AuditRuleBase {
  type: 'field_format';
  severity: AuditSeverity;
  field: string;
  /** Regex the whole value must match, e.g. `^[A-Z]{5}[0-9]{4}[A-Z]$` for an Indian PAN. */
  pattern?: string;
  flags?: string;
  allowedValues?: string[];
}

export interface AiAnomalyRule extends AuditRuleBase {
  type: 'ai_anomaly';
  instructions: string;
  /** AI findings below this severity are ignored. */
  minSeverity?: AuditSeverity;
}

export type DeterministicAuditRule =
  | RequiredFieldRule
  | CompletenessRule
  | CrossFieldRule
  | NumericRangeRule
  | DateRangeRule
  | TextPatternRule
  | FieldFormatRule;

export type AuditRule = DeterministicAuditRule | AiAnomalyRule;

export interface AuditThresholds {
  /** The audit outcome is `failed` if any active finding is at or above this severity. */
  failOnSeverity: AuditSeverity;
}

/**
 * How numeric dates such as `03/04/2026` are read. `dmy` = day/month/year (India, UK, most of Europe),
 * `mdy` = month/day/year (US). `auto` uses the value when it is unambiguous and `dmy` when it is not.
 */
export type AuditDateOrder = 'auto' | 'dmy' | 'mdy';

export interface AuditConfigInput {
  name: string;
  description?: string;
  extractionSchema: ExtractionFieldSchema[];
  rules: AuditRule[];
  thresholds: AuditThresholds;
  dateOrder?: AuditDateOrder;
}

export interface AuditConfig extends AuditConfigInput {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditTemplate {
  id: string;
  name: string;
  description: string;
  config: AuditConfigInput;
}

export type AuditFieldSource = 'ai' | 'provided';

export interface AuditFieldValue {
  value: unknown;
  source: AuditFieldSource;
  evidenceIds: string[];
  confidence?: number;
  /**
   * Canonical form of `value` used by the checks: numbers without currency symbols, ISO dates, trimmed text.
   * `null` means the value is missing or a placeholder such as "N/A". Absent when the raw value cannot be normalized.
   */
  normalized?: string | number | boolean | string[] | null;
}

export type AuditFindingSource = 'rule' | 'ai';

export type AuditReviewStatus = 'open' | 'confirmed' | 'dismissed' | 'resolved';

export interface AuditFindingReview {
  status: AuditReviewStatus;
  reviewer?: string;
  note?: string;
  updatedAt?: string;
}

export interface AuditFinding {
  id: string;
  ruleId: string;
  ruleVersion: number;
  ruleType: AuditRuleType;
  source: AuditFindingSource;
  severity: AuditSeverity;
  title: string;
  explanation: string;
  fields: string[];
  evidenceIds: string[];
  /** Only on AI findings: whether the model read it from the document or inferred it. */
  aiKind?: AiStatementKind;
  review: AuditFindingReview;
}

export type AuditRuleOutcome = 'passed' | 'failed' | 'skipped' | 'error';

export interface AuditRuleResult {
  ruleId: string;
  ruleVersion: number;
  ruleType: AuditRuleType;
  source: AuditFindingSource;
  outcome: AuditRuleOutcome;
  message: string;
  findingIds: string[];
}

export type AuditOutcome = 'passed' | 'passed_with_findings' | 'incomplete' | 'failed';

export interface AuditSummary {
  outcome: AuditOutcome;
  reviewState: 'not_required' | 'pending' | 'reviewed';
  /** Average AI extraction confidence across extracted fields (0..1), when AI fields are present. */
  aiConfidence?: number;
  rules: Record<AuditRuleOutcome, number> & { total: number };
  findings: {
    total: number;
    active: number;
    bySeverity: Record<AuditSeverity, number>;
    bySource: Record<AuditFindingSource, number>;
    byReviewStatus: Record<AuditReviewStatus, number>;
  };
}

export interface AuditHistoryEvent {
  at: string;
  type: 'run_created' | 'finding_reviewed';
  findingId?: string;
  fromStatus?: AuditReviewStatus;
  toStatus?: AuditReviewStatus;
  reviewer?: string;
  note?: string;
}

export interface AuditRun {
  id: string;
  documentId: string;
  configId: string;
  configVersion: number;
  /** Exact configuration (including rule versions) the run executed against. */
  configSnapshot: AuditConfig;
  fields: Record<string, AuditFieldValue>;
  ruleResults: AuditRuleResult[];
  findings: AuditFinding[];
  summary: AuditSummary;
  warnings: Array<{ code: string; message: string }>;
  aiExecutionIds: string[];
  history: AuditHistoryEvent[];
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

/* ==================== Milestone 5: Agentic AI Engine ==================== */

export type AgentRole =
  | 'document_understanding'
  | 'classification'
  | 'extraction'
  | 'completeness'
  | 'consistency'
  | 'anomaly'
  | 'audit_findings';

export type WorkflowStepType = 'agent' | 'parallel' | 'checkpoint' | 'condition';

export interface WorkflowStepCondition {
  /** Dot-separated path in workflow state, e.g. "classification.label" or "completeness.complete". */
  path: string;
  equals?: unknown;
  notEquals?: unknown;
  exists?: boolean;
}

export interface WorkflowStepDefinition {
  id: string;
  name: string;
  type: WorkflowStepType;
  agent?: AgentRole;
  /** Optional target agent role to hand off to after this step completes. */
  handoffTo?: AgentRole;
  /** Child steps executed concurrently when type === 'parallel'. */
  steps?: WorkflowStepDefinition[];
  /** Condition evaluated when type === 'condition'. */
  condition?: WorkflowStepCondition;
  /** Steps to run when condition evaluates to true. */
  onTrue?: WorkflowStepDefinition[];
  /** Steps to run when condition evaluates to false. */
  onFalse?: WorkflowStepDefinition[];
  /** Retry count for failed agent steps (default 0). */
  maxRetries?: number;
  /** Prompt shown to a human reviewer when type === 'checkpoint'. */
  approvalMessage?: string;
}

export interface AgentWorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  steps: WorkflowStepDefinition[];
}

export interface AgentToolCallTrace {
  tool: string;
  status: 'succeeded' | 'failed';
  durationMs: number;
  inputSummary?: Record<string, unknown>;
  outputRef?: string;
  error?: string;
}

export type AgentStepStatus = 'pending' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'skipped' | 'cancelled';

export interface AgentCheckpointApproval {
  decision: 'approved' | 'rejected';
  reviewer?: string;
  note?: string;
  decidedAt: string;
}

export interface AgentStepTrace {
  stepId: string;
  stepName: string;
  type: WorkflowStepType;
  agent?: AgentRole;
  status: AgentStepStatus;
  attempts: number;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  toolCalls: AgentToolCallTrace[];
  output?: Record<string, unknown>;
  handoffTo?: AgentRole;
  error?: string;
  approval?: AgentCheckpointApproval;
}

export type AgentRunStatus = 'pending' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';

export interface AgentWorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  documentId: string;
  status: AgentRunStatus;
  currentStepId?: string;
  state: Record<string, unknown>;
  traces: AgentStepTrace[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
  error?: string;
}

export interface StartAgentRunRequest {
  documentId: string;
  workflowId: string;
  auditConfigId?: string;
  extractionSchema?: ExtractionFieldSchema[];
}

export interface ApproveAgentRunRequest {
  approved: boolean;
  reviewer?: string;
  note?: string;
}


/* ==================== Milestone 6: Developer Platform ==================== */

/** Permission scopes for API keys. `read` = GET; `write` = mutating calls; `admin` = developer/key management. */
export type ApiKeyScope = 'read' | 'write' | 'admin';

/** Public view of an API key. The plaintext key is only returned once, at creation or rotation. */
export interface ApiKeyRecord {
  id: string;
  orgId?: string;
  name: string;
  /** First characters of the key so users can recognize it, e.g. `dik_live_a1b2`. */
  prefix: string;
  scopes: ApiKeyScope[];
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
  /** Set when this key replaced another key via rotation. */
  rotatedFromId?: string;
}

export interface CreateApiKeyRequest {
  name: string;
  scopes: ApiKeyScope[];
}

export interface CreatedApiKey {
  key: string;
  record: ApiKeyRecord;
}

export interface ApiKeyUsageDay {
  day: string; // YYYY-MM-DD (UTC)
  requests: number;
  reads: number;
  writes: number;
  errors: number;
}

export interface ApiKeyUsage {
  keyId: string;
  name: string;
  totalRequests: number;
  days: ApiKeyUsageDay[];
}

export const PLATFORM_EVENT_TYPES = [
  'document.processed',
  'document.failed',
  'audit.completed',
  'agent.run.waiting_approval',
  'agent.run.completed',
  'agent.run.failed',
  'webhook.test',
] as const;

export type PlatformEventType = (typeof PLATFORM_EVENT_TYPES)[number];

export interface PlatformEvent<TData = Record<string, unknown>> {
  id: string;
  type: PlatformEventType;
  createdAt: string;
  data: TData;
}

export interface WebhookEndpointRecord {
  id: string;
  orgId?: string;
  url: string;
  /** Event types this endpoint receives. `*` means all events. */
  events: Array<PlatformEventType | '*'>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreatedWebhookEndpoint {
  /** Signing secret. Returned only at creation; use it to verify the `DI-Signature` header. */
  secret: string;
  endpoint: WebhookEndpointRecord;
}

export type WebhookDeliveryStatus = 'pending' | 'succeeded' | 'failed';

export interface WebhookDeliveryRecord {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: PlatformEventType;
  status: WebhookDeliveryStatus;
  attempts: number;
  maxAttempts: number;
  responseStatus?: number;
  error?: string;
  nextAttemptAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWebhookEndpointRequest {
  url: string;
  events?: Array<PlatformEventType | '*'>;
}

/* ==================== Background jobs ==================== */

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface JobError {
  code: string;
  message: string;
}

/** A unit of background work. Currently only document processing. */
export interface JobRecord {
  id: string;
  documentId: string;
  type: 'process';
  status: JobStatus;
  /** Attempts started so far, including the current one. */
  attempts: number;
  maxAttempts: number;
  /** Earliest time the job may run (ISO 8601). */
  runAt: string;
  /** Lock expiry while running (ISO 8601). */
  lockedUntil?: string;
  lastError?: JobError;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

/* ==================== Accounts & Organizations ==================== */

export type OrgRole = 'org_admin' | 'developer';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface OrgMembership {
  id: string;
  orgId: string;
  userId: string;
  role: OrgRole;
  createdAt: string;
}

export interface OrgMemberSummary {
  userId: string;
  email: string;
  name: string;
  role: OrgRole;
  joinedAt: string;
}

export interface OrgInvite {
  id: string;
  orgId: string;
  email: string;
  role: OrgRole;
  token: string;
  invitedByUserId: string;
  createdAt: string;
  acceptedAt?: string;
}

export interface AuthSession {
  user: UserAccount;
  org: Organization;
  role: OrgRole;
  orgs: Array<{ org: Organization; role: OrgRole }>;
  /** True for the platform super admin, who sees every organization. */
  isSuperAdmin?: boolean;
}

export interface PlatformAdminOverview {
  totals: {
    organizations: number;
    users: number;
    documents: number;
    storageBytes: number;
    apiKeys: number;
    webhooks: number;
    requests: number;
  };
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    createdAt: string;
    memberCount: number;
    documentCount: number;
    storageBytes: number;
    keyCount: number;
    webhookCount: number;
    requests: number;
    lastActivityAt?: string;
    members: Array<{ userId: string; name: string; email: string; role: OrgRole }>;
  }>;
  users: Array<
    UserAccount & {
      orgCount: number;
      orgs: Array<{ orgId: string; orgName: string; role: OrgRole }>;
      documentCount: number;
      lastUploadAt?: string;
    }
  >;
  recentDocuments: Array<{
    id: string;
    filename: string;
    status: ProcessingStatus;
    sizeBytes: number;
    createdAt: string;
    orgId?: string;
    orgName?: string;
    uploadedBy?: string;
    uploadedByName?: string;
  }>;
}
