import { randomUUID } from 'node:crypto';
import {
  detectFileType,
  parseDocument,
  renderPdfPage,
  validateIngestedFile,
} from './parsers';
import { EvidenceTracker, pageLocation } from './evidence';
import { extractDocumentLayout } from './layout';
import { deriveStatus, normalizeDocument } from './normalization';
import { createOcrEngine, type OcrEngine } from './ocr';
import type {
  DocumentEngineConfig,
  IngestedFile,
  NormalizedDocument,
  ParsedDocument,
  ParsedPage,
  ProcessDocumentInput,
  ProcessingError,
  ProcessingWarning,
  StageResult,
} from 'shared-types';
import { DEFAULT_ENGINE_CONFIG } from 'shared-types';
import { sha256 } from './checksum';

export interface DocumentEngineOptions {
  config?: Partial<DocumentEngineConfig>;
  ocrEngine?: OcrEngine;
}

function nowIso(): string {
  return new Date().toISOString();
}

function markStage(
  stages: StageResult[],
  name: string,
  status: StageResult['status'],
  startedAt: string,
  message?: string,
): void {
  const completedAt = nowIso();
  stages.push({
    name,
    status,
    startedAt,
    completedAt,
    durationMs: Date.parse(completedAt) - Date.parse(startedAt),
    message,
  });
}

function isScannedPage(page: ParsedPage, threshold: number): boolean {
  const compact = page.text.replace(/\s+/g, '');
  return page.isScannedHint || compact.length < threshold;
}

export class DocumentEngine {
  private readonly config: DocumentEngineConfig;
  private readonly ocrEngine: OcrEngine;
  private readonly ownsOcr: boolean;

  constructor(options: DocumentEngineOptions = {}) {
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...options.config };
    this.ocrEngine = options.ocrEngine ?? createOcrEngine();
    this.ownsOcr = !options.ocrEngine;
  }

  getConfig(): DocumentEngineConfig {
    return { ...this.config };
  }

  async process(input: ProcessDocumentInput): Promise<NormalizedDocument> {
    const documentId = input.documentId ?? `doc_${randomUUID()}`;
    const startedAt = nowIso();
    const stages: StageResult[] = [];
    const warnings: ProcessingWarning[] = [];
    const errors: ProcessingError[] = [];
    const evidence = new EvidenceTracker(documentId);
    const file = input.file;

    let mimeType = file.declaredMimeType ?? 'application/octet-stream';
    let parsed: ParsedDocument | undefined;
    const workingPages: ParsedPage[] = [];
    const ocrFlags = new Map<number, boolean>();
    const scannedFlags = new Map<number, boolean>();

    const ingestStarted = nowIso();
    try {
      if (!file.filename) {
        throw new Error('Filename is required.');
      }
      markStage(stages, 'ingestion', 'completed', ingestStarted);
    } catch (error) {
      errors.push({
        code: 'INGESTION_FAILED',
        message: error instanceof Error ? error.message : 'Ingestion failed.',
        stage: 'ingestion',
        recoverable: false,
      });
      markStage(stages, 'ingestion', 'failed', ingestStarted);
      return this.finalize({
        documentId,
        file,
        mimeType,
        startedAt,
        stages,
        warnings,
        errors,
        evidence,
        parsed,
        workingPages,
        ocrFlags,
        scannedFlags,
      });
    }

    const detectStarted = nowIso();
    try {
      const detected = await detectFileType(file.buffer, file.filename, file.declaredMimeType);
      mimeType = detected.mimeType;
      const validation = validateIngestedFile(file, detected, {
        maxSizeBytes: this.config.maxSizeBytes,
        allowedMimeTypes: this.config.allowedMimeTypes,
      });
      if (!validation.ok) {
        errors.push(...validation.errors);
        markStage(stages, 'detection', 'failed', detectStarted, validation.errors[0]?.message);
        return this.finalize({
          documentId,
          file,
          mimeType,
          startedAt,
          stages,
          warnings,
          errors,
          evidence,
          parsed,
          workingPages,
          ocrFlags,
          scannedFlags,
        });
      }
      markStage(stages, 'detection', 'completed', detectStarted, mimeType);
    } catch (error) {
      errors.push({
        code: 'DETECTION_FAILED',
        message: error instanceof Error ? error.message : 'File type detection failed.',
        stage: 'detection',
        recoverable: false,
      });
      markStage(stages, 'detection', 'failed', detectStarted);
      return this.finalize({
        documentId,
        file,
        mimeType,
        startedAt,
        stages,
        warnings,
        errors,
        evidence,
        parsed,
        workingPages,
        ocrFlags,
        scannedFlags,
      });
    }

    const parseStarted = nowIso();
    try {
      parsed = await parseDocument(file, mimeType);
      workingPages.push(...parsed.pages.map((page) => ({ ...page, items: [...page.items] })));
      warnings.push(...parsed.warnings);
      markStage(stages, 'parsing', 'completed', parseStarted);
    } catch (error) {
      errors.push({
        code: 'PARSING_FAILED',
        message: error instanceof Error ? error.message : 'Document parsing failed.',
        stage: 'parsing',
        recoverable: true,
      });
      markStage(stages, 'parsing', 'failed', parseStarted);
    }

    const scanStarted = nowIso();
    try {
      for (const page of workingPages) {
        const scanned = isScannedPage(page, this.config.scannedTextThreshold);
        scannedFlags.set(page.pageNumber, scanned);
        if (scanned) {
          warnings.push({
            code: 'SCANNED_PAGE_DETECTED',
            message: `Page ${page.pageNumber} appears to be scanned or image-based.`,
            stage: 'scan-detection',
            pageNumber: page.pageNumber,
          });
        }
      }
      markStage(stages, 'scan-detection', 'completed', scanStarted);
    } catch (error) {
      errors.push({
        code: 'SCAN_DETECTION_FAILED',
        message: error instanceof Error ? error.message : 'Scanned-page detection failed.',
        stage: 'scan-detection',
        recoverable: true,
      });
      markStage(stages, 'scan-detection', 'failed', scanStarted);
    }

    const ocrStarted = nowIso();
    if (!this.config.ocrEnabled) {
      markStage(stages, 'ocr', 'skipped', ocrStarted, 'OCR disabled by configuration.');
    } else {
      try {
        for (const page of workingPages) {
          const scanned = scannedFlags.get(page.pageNumber) ?? false;
          if (!scanned) {
            ocrFlags.set(page.pageNumber, false);
            continue;
          }

          let image = page.imageBuffer;
          if (!image && mimeType === 'application/pdf') {
            try {
              image = await renderPdfPage(file.buffer, page.pageNumber);
            } catch (error) {
              warnings.push({
                code: 'PDF_RENDER_FAILED',
                message:
                  error instanceof Error
                    ? `Could not render page ${page.pageNumber} for OCR: ${error.message}`
                    : `Could not render page ${page.pageNumber} for OCR.`,
                stage: 'ocr',
                pageNumber: page.pageNumber,
              });
            }
          }

          if (!image) {
            ocrFlags.set(page.pageNumber, false);
            warnings.push({
              code: 'OCR_SKIPPED',
              message: `OCR skipped for page ${page.pageNumber} because no image was available.`,
              stage: 'ocr',
              pageNumber: page.pageNumber,
            });
            continue;
          }

          const ocr = await this.ocrEngine.recognize(image, this.config.ocrLanguage);
          page.text = ocr.text || page.text;
          page.items = ocr.items.length > 0 ? ocr.items : page.items;
          page.imageBuffer = image;
          ocrFlags.set(page.pageNumber, true);
        }
        markStage(stages, 'ocr', 'completed', ocrStarted);
      } catch (error) {
        errors.push({
          code: 'OCR_FAILED',
          message: error instanceof Error ? error.message : 'OCR failed.',
          stage: 'ocr',
          recoverable: true,
        });
        markStage(stages, 'ocr', 'failed', ocrStarted);
      }
    }

    return this.finalize({
      documentId,
      file,
      mimeType,
      startedAt,
      stages,
      warnings,
      errors,
      evidence,
      parsed,
      workingPages,
      ocrFlags,
      scannedFlags,
    });
  }

  async terminate(): Promise<void> {
    if (this.ownsOcr) {
      await this.ocrEngine.terminate();
    }
  }

  private finalize(args: {
    documentId: string;
    file: IngestedFile;
    mimeType: string;
    startedAt: string;
    stages: StageResult[];
    warnings: ProcessingWarning[];
    errors: ProcessingError[];
    evidence: EvidenceTracker;
    parsed?: ParsedDocument;
    workingPages: ParsedPage[];
    ocrFlags: Map<number, boolean>;
    scannedFlags: Map<number, boolean>;
  }): NormalizedDocument {
    const layoutStarted = nowIso();
    let layouts = args.workingPages.map((page) => ({
      pageNumber: page.pageNumber,
      blocks: [] as NormalizedDocument['pages'][number]['blocks'],
      tables: [] as NormalizedDocument['pages'][number]['tables'],
    }));

    try {
      layouts = extractDocumentLayout(args.workingPages, args.parsed?.rawTables);
      markStage(args.stages, 'layout', 'completed', layoutStarted);
    } catch (error) {
      args.errors.push({
        code: 'LAYOUT_FAILED',
        message: error instanceof Error ? error.message : 'Layout extraction failed.',
        stage: 'layout',
        recoverable: true,
      });
      markStage(args.stages, 'layout', 'failed', layoutStarted);
    }

    const evidenceStarted = nowIso();
    try {
      if (args.parsed?.metadata) {
        args.evidence.add({
          source: 'metadata',
          text: args.parsed.metadata.title ?? args.file.filename,
          location: {},
        });
      }

      for (const page of args.workingPages) {
        const ocrApplied = args.ocrFlags.get(page.pageNumber) ?? false;
        if (page.text.trim()) {
          args.evidence.add({
            source: ocrApplied ? 'ocr' : 'embedded-text',
            text: page.text.slice(0, 500),
            location: pageLocation(page.pageNumber),
            confidence: ocrApplied ? 0.8 : 1,
          });
        }

        const layout = layouts.find((entry) => entry.pageNumber === page.pageNumber);
        for (const block of layout?.blocks ?? []) {
          const ref = args.evidence.add({
            source: 'layout',
            text: block.text,
            location: pageLocation(page.pageNumber, block.bbox, { blockId: block.id }),
          });
          block.evidenceId = ref.id;
        }
        for (const table of layout?.tables ?? []) {
          const ref = args.evidence.add({
            source: 'table',
            text: table.cells.map((cell) => cell.text).join(' | '),
            location: pageLocation(page.pageNumber, undefined, { tableId: table.id }),
          });
          table.evidenceId = ref.id;
        }
      }
      markStage(args.stages, 'evidence', 'completed', evidenceStarted);
    } catch (error) {
      args.errors.push({
        code: 'EVIDENCE_FAILED',
        message: error instanceof Error ? error.message : 'Evidence tracking failed.',
        stage: 'evidence',
        recoverable: true,
      });
      markStage(args.stages, 'evidence', 'failed', evidenceStarted);
    }

    const normalizeStarted = nowIso();
    const pages = args.workingPages.map((page) => {
      const layout = layouts.find((entry) => entry.pageNumber === page.pageNumber);
      const pageEvidence = args.evidence.findByPage(page.pageNumber).map((item) => item.id);
      return {
        pageNumber: page.pageNumber,
        width: page.width,
        height: page.height,
        text: page.text,
        isScanned: args.scannedFlags.get(page.pageNumber) ?? false,
        ocrApplied: args.ocrFlags.get(page.pageNumber) ?? false,
        blocks: layout?.blocks ?? [],
        tables: layout?.tables ?? [],
        evidenceIds: pageEvidence,
      };
    });

    const status = deriveStatus(args.errors, pages);
    markStage(args.stages, 'normalization', 'completed', normalizeStarted);

    return normalizeDocument({
      id: args.documentId,
      source: {
        filename: args.file.filename,
        mimeType: args.mimeType,
        sizeBytes: args.file.buffer.length,
        checksum: sha256(args.file.buffer),
      },
      status,
      metadata: args.parsed?.metadata ?? { pageCount: pages.length },
      pages,
      evidence: args.evidence.list(),
      warnings: args.warnings,
      errors: args.errors,
      stages: args.stages,
      startedAt: args.startedAt,
      completedAt: nowIso(),
    });
  }
}

export function createDocumentEngine(options?: DocumentEngineOptions): DocumentEngine {
  return new DocumentEngine(options);
}
