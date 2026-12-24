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
  | 'field_interpret'
  | 'field_answer'
  | 'audit_plan'
  | 'audit_evaluate'
  | 'suggest';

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

// ---------------------------------------------------------------------------
// Developer platform
// ---------------------------------------------------------------------------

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
