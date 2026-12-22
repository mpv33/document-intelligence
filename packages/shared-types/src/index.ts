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
  maxSizeBytes: 25 * 1024 * 1024,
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
