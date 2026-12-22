export type ProcessingStatus = 'queued' | 'processing' | 'completed' | 'partial' | 'failed';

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
