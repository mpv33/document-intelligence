export type {
  AiAuditCheck,
  AiAuditCheckResult,
  AiAuditFinding,
  AiAuditOutcome,
  AiAuditRun,
  AiAuditSeverity,
  AiAuditTemplate,
  DocumentSuggestions,
  FieldReviewStatus,
  FieldRun,
  FieldValueReview,
  PromptField,
  PromptFieldValue,
  SavedPrompt,
  AuthSession,
  OrgInvite,
  OrgMemberSummary,
  OrgRole,
  PlatformAdminOverview,
} from 'shared-types';

export type ProcessingStatus = 'queued' | 'processing' | 'completed' | 'partial' | 'failed';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface JobRecord {
  id: string;
  documentId: string;
  type: 'process';
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  runAt: string;
  lockedUntil?: string;
  lastError?: { code: string; message: string };
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EvidenceRef {
  id: string;
  documentId: string;
  source: string;
  location: {
    pageNumber?: number;
    blockId?: string;
    tableId?: string;
    bbox?: BoundingBox;
  };
  text?: string;
  confidence?: number;
}

export interface LayoutBlock {
  id: string;
  type: string;
  text: string;
  bbox?: BoundingBox;
  evidenceId?: string;
}

export interface ExtractedTable {
  id: string;
  pageNumber: number;
  rows: number;
  columns: number;
  cells: Array<{ row: number; column: number; text: string }>;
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

export interface NormalizedDocument {
  id: string;
  source: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    checksum: string;
  };
  status: ProcessingStatus;
  metadata: {
    title?: string;
    author?: string;
    pageCount: number;
    format?: string;
    createdAt?: string;
    modifiedAt?: string;
    producer?: string;
    creator?: string;
  };
  pages: NormalizedPage[];
  text: string;
  tables: ExtractedTable[];
  evidence: EvidenceRef[];
  warnings: Array<{ code: string; message: string; stage: string; pageNumber?: number }>;
  errors: Array<{ code: string; message: string; stage: string; recoverable: boolean }>;
  processing: {
    stages: Array<{ name: string; status: string; durationMs?: number; message?: string }>;
    startedAt: string;
    completedAt?: string;
    durationMs?: number;
  };
}

export interface DocumentRecord {
  id: string;
  orgId?: string;
  uploadedBy?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: ProcessingStatus;
  createdAt: string;
  updatedAt: string;
  result?: NormalizedDocument;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export type AiOperation = 'classify' | 'extract' | 'summarize' | 'qa' | 'compare' | 'analyze';

export interface AiExecutionMetadata {
  executionId: string;
  operation: AiOperation;
  provider: string;
  model: string;
  promptName: string;
  promptVersion: string;
  durationMs: number;
  attempts: number;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  createdAt: string;
}

export interface AiStatement {
  text: string;
  kind: 'fact' | 'inference';
  confidence?: number;
  evidenceIds: string[];
}

export interface AiResult<T> {
  data: T;
  execution: AiExecutionMetadata;
}

export interface ExtractionFieldSchema {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'string[]';
  description?: string;
  required?: boolean;
}

export type AuditSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';
export type AuditReviewStatus = 'open' | 'confirmed' | 'dismissed' | 'resolved';
export type AuditOutcome = 'passed' | 'passed_with_findings' | 'incomplete' | 'failed';
export type AuditRuleOutcome = 'passed' | 'failed' | 'skipped' | 'error';

/** Rule definitions are edited as JSON in the UI, so only the common fields are typed. */
export interface AuditRule {
  id: string;
  name: string;
  type: string;
  severity?: AuditSeverity;
  version?: number;
  [key: string]: unknown;
}

export interface AuditConfigInput {
  name: string;
  description?: string;
  extractionSchema: ExtractionFieldSchema[];
  rules: AuditRule[];
  thresholds: { failOnSeverity: AuditSeverity };
  dateOrder?: AuditDateOrder;
}

export type AuditDateOrder = 'auto' | 'dmy' | 'mdy';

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

export interface AuditFinding {
  id: string;
  ruleId: string;
  ruleVersion: number;
  ruleType: string;
  source: 'rule' | 'ai';
  severity: AuditSeverity;
  title: string;
  explanation: string;
  fields: string[];
  evidenceIds: string[];
  aiKind?: 'fact' | 'inference';
  review: { status: AuditReviewStatus; reviewer?: string; note?: string; updatedAt?: string };
}

export interface AuditRuleResult {
  ruleId: string;
  ruleVersion: number;
  ruleType: string;
  source: 'rule' | 'ai';
  outcome: AuditRuleOutcome;
  message: string;
  findingIds: string[];
}

export interface AuditRun {
  id: string;
  documentId: string;
  configId: string;
  configVersion: number;
  configSnapshot: AuditConfig;
  fields: Record<
    string,
    {
      value: unknown;
      source: 'ai' | 'provided';
      evidenceIds: string[];
      confidence?: number;
      /** Canonical form used by the checks. null = missing or placeholder. Absent = raw value could not be read as its type. */
      normalized?: string | number | boolean | string[] | null;
    }
  >;
  ruleResults: AuditRuleResult[];
  findings: AuditFinding[];
  summary: {
    outcome: AuditOutcome;
    reviewState: 'not_required' | 'pending' | 'reviewed';
    aiConfidence?: number;
    rules: Record<AuditRuleOutcome, number> & { total: number };
    findings: { total: number; active: number };
  };
  warnings: Array<{ code: string; message: string }>;
  aiExecutionIds: string[];
  history: Array<{
    at: string;
    type: 'run_created' | 'finding_reviewed';
    findingId?: string;
    fromStatus?: AuditReviewStatus;
    toStatus?: AuditReviewStatus;
    reviewer?: string;
    note?: string;
  }>;
  durationMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface AgentWorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: number;
  steps: Array<{
    id: string;
    name: string;
    type: 'agent' | 'parallel' | 'checkpoint' | 'condition';
    agent?: string;
    approvalMessage?: string;
  }>;
}

export interface AgentToolCallTrace {
  tool: string;
  status: 'succeeded' | 'failed';
  durationMs: number;
  inputSummary?: Record<string, unknown>;
  outputRef?: string;
  error?: string;
}

export interface AgentStepTrace {
  stepId: string;
  stepName: string;
  type: 'agent' | 'parallel' | 'checkpoint' | 'condition';
  agent?: string;
  status: 'pending' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'skipped' | 'cancelled';
  attempts: number;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  toolCalls: AgentToolCallTrace[];
  output?: Record<string, unknown>;
  handoffTo?: string;
  error?: string;
  approval?: {
    decision: 'approved' | 'rejected';
    reviewer?: string;
    note?: string;
    decidedAt: string;
  };
}

export interface AgentWorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  documentId: string;
  status: 'pending' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';
  currentStepId?: string;
  state: Record<string, unknown>;
  traces: AgentStepTrace[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
  error?: string;
}


/* ---------- Developer platform ---------- */

export type ApiKeyScope = 'read' | 'write' | 'admin';

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  scopes: ApiKeyScope[];
  createdAt: string;
  lastUsedAt?: string;
  revokedAt?: string;
  rotatedFromId?: string;
}

export interface CreatedApiKey {
  key: string;
  record: ApiKeyRecord;
}

export interface ApiKeyUsageDay {
  day: string;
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

export type PlatformEventType =
  | 'document.processed'
  | 'document.failed'
  | 'audit.completed'
  | 'agent.run.waiting_approval'
  | 'agent.run.completed'
  | 'agent.run.failed'
  | 'webhook.test';

export interface WebhookEndpointRecord {
  id: string;
  url: string;
  events: Array<PlatformEventType | '*'>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreatedWebhookEndpoint {
  secret: string;
  endpoint: WebhookEndpointRecord;
}

export interface WebhookDeliveryRecord {
  id: string;
  endpointId: string;
  eventId: string;
  eventType: PlatformEventType;
  status: 'pending' | 'succeeded' | 'failed';
  attempts: number;
  maxAttempts: number;
  responseStatus?: number;
  error?: string;
  nextAttemptAt?: string;
  createdAt: string;
  updatedAt: string;
}
