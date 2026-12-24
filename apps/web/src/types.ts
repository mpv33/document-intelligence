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
