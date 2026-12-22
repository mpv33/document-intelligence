import { describe, expect, it } from 'vitest';
import { deriveStatus, joinDocumentText, normalizeDocument } from 'document-engine';
import type { ProcessingError } from 'shared-types';

const fatal: ProcessingError = {
  code: 'UNSUPPORTED_FILE_TYPE',
  message: 'Unsupported',
  stage: 'validation',
  recoverable: false,
};
const recoverable: ProcessingError = {
  code: 'OCR_FAILED',
  message: 'OCR crashed',
  stage: 'ocr',
  recoverable: true,
};
const withText = [{ text: 'hello' }];
const blankText = [{ text: '   ' }];

describe('deriveStatus', () => {
  it('is completed when there are no errors and text exists', () => {
    expect(deriveStatus([], withText)).toBe('completed');
  });

  it('is failed when there is no text and no errors', () => {
    expect(deriveStatus([], blankText)).toBe('failed');
  });

  it('is partial when a recoverable error occurred but text was recovered', () => {
    expect(deriveStatus([recoverable], withText)).toBe('partial');
  });

  it('is failed for a fatal error with no text', () => {
    expect(deriveStatus([fatal], blankText)).toBe('failed');
  });

  it('is partial for a fatal error when some text was still recovered', () => {
    expect(deriveStatus([fatal], withText)).toBe('partial');
  });
});

describe('joinDocumentText', () => {
  it('trims pages, drops empty ones, and separates pages with a blank line', () => {
    expect(joinDocumentText([{ text: ' A ' }, { text: '' }, { text: 'B\n' }])).toBe('A\n\nB');
  });
});

describe('normalizeDocument', () => {
  it('builds text, page count, tables, and duration from the pages', () => {
    const doc = normalizeDocument({
      id: 'doc_1',
      source: { filename: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 10, checksum: 'abc' },
      status: 'completed',
      metadata: { pageCount: 0 },
      pages: [
        { pageNumber: 1, text: 'Page one', isScanned: false, ocrApplied: false, blocks: [], tables: [], evidenceIds: [] },
        {
          pageNumber: 2,
          text: 'Page two',
          isScanned: false,
          ocrApplied: false,
          blocks: [],
          tables: [{ id: 't1', pageNumber: 2, rows: 1, columns: 1, cells: [{ row: 0, column: 0, text: 'x' }] }],
          evidenceIds: [],
        },
      ],
      evidence: [],
      warnings: [],
      errors: [],
      stages: [],
      startedAt: '2026-01-01T00:00:00.000Z',
      completedAt: '2026-01-01T00:00:02.500Z',
    });

    expect(doc.text).toBe('Page one\n\nPage two');
    expect(doc.metadata.pageCount).toBe(2);
    expect(doc.tables).toHaveLength(1);
    expect(doc.processing.durationMs).toBe(2500);
  });
});
