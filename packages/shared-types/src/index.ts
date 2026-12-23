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

export type AiOperation = 'classify' | 'extract' | 'summarize' | 'qa' | 'compare' | 'analyze';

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
