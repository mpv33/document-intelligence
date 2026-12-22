import type {
  DocumentMetadata,
  DocumentSource,
  EvidenceRef,
  ExtractedTable,
  LayoutBlock,
  NormalizedDocument,
  NormalizedPage,
  ProcessingError,
  ProcessingStatus,
  ProcessingWarning,
  StageResult,
} from 'shared-types';

export interface NormalizePageInput {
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

export interface NormalizeDocumentInput {
  id: string;
  source: DocumentSource;
  status: ProcessingStatus;
  metadata: DocumentMetadata;
  pages: NormalizePageInput[];
  evidence: EvidenceRef[];
  warnings: ProcessingWarning[];
  errors: ProcessingError[];
  stages: StageResult[];
  startedAt: string;
  completedAt?: string;
}

export function joinDocumentText(pages: Array<{ text: string }>): string {
  return pages
    .map((page) => page.text.trim())
    .filter(Boolean)
    .join('\n\n');
}

export function deriveStatus(
  errors: ProcessingError[],
  pages: Array<{ text: string }>,
): ProcessingStatus {
  const fatal = errors.some((error) => !error.recoverable);
  const hasText = pages.some((page) => page.text.trim().length > 0);

  if (fatal && !hasText) {
    return 'failed';
  }
  if (errors.length > 0 || !hasText) {
    return hasText ? 'partial' : 'failed';
  }
  return 'completed';
}

export function normalizeDocument(input: NormalizeDocumentInput): NormalizedDocument {
  const pages: NormalizedPage[] = input.pages.map((page) => ({
    pageNumber: page.pageNumber,
    width: page.width,
    height: page.height,
    text: page.text,
    isScanned: page.isScanned,
    ocrApplied: page.ocrApplied,
    blocks: page.blocks,
    tables: page.tables,
    evidenceIds: page.evidenceIds,
  }));

  const completedAt = input.completedAt ?? new Date().toISOString();
  const started = Date.parse(input.startedAt);
  const ended = Date.parse(completedAt);

  return {
    id: input.id,
    source: input.source,
    status: input.status,
    metadata: {
      ...input.metadata,
      pageCount: input.metadata.pageCount || pages.length,
    },
    pages,
    text: joinDocumentText(pages),
    tables: pages.flatMap((page) => page.tables),
    evidence: input.evidence,
    warnings: input.warnings,
    errors: input.errors,
    processing: {
      stages: input.stages,
      startedAt: input.startedAt,
      completedAt,
      durationMs: Number.isFinite(started) && Number.isFinite(ended) ? ended - started : undefined,
    },
  };
}
