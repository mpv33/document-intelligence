import { describe, expect, it } from 'vitest';
import { createDocumentEngine, detectFileType, validateIngestedFile } from 'document-engine';
import { DEFAULT_ENGINE_CONFIG } from 'shared-types';
import { createDocx, createTextImage, createTextPdf } from './helpers';

describe('file detection and validation', () => {
  it('detects a PDF and accepts it', async () => {
    const buffer = await createTextPdf();
    const detected = await detectFileType(buffer, 'invoice.pdf', 'application/pdf');
    expect(detected.mimeType).toBe('application/pdf');
    expect(detected.supported).toBe(true);

    const validation = validateIngestedFile(
      { buffer, filename: 'invoice.pdf' },
      detected,
      {
        maxSizeBytes: DEFAULT_ENGINE_CONFIG.maxSizeBytes,
        allowedMimeTypes: DEFAULT_ENGINE_CONFIG.allowedMimeTypes,
      },
    );
    expect(validation.ok).toBe(true);
  });

  it('rejects unsupported and oversized files', async () => {
    const buffer = Buffer.from('not-a-document');
    const detected = await detectFileType(buffer, 'notes.txt', 'text/plain');
    const unsupported = validateIngestedFile(
      { buffer, filename: 'notes.txt' },
      detected,
    );
    expect(unsupported.ok).toBe(false);
    expect(unsupported.errors[0]?.code).toBe('UNSUPPORTED_FILE_TYPE');

    const pdf = await createTextPdf();
    const pdfType = await detectFileType(pdf, 'invoice.pdf');
    const oversized = validateIngestedFile(
      { buffer: pdf, filename: 'invoice.pdf' },
      pdfType,
      { maxSizeBytes: 10, allowedMimeTypes: DEFAULT_ENGINE_CONFIG.allowedMimeTypes },
    );
    expect(oversized.errors.some((error) => error.code === 'FILE_TOO_LARGE')).toBe(true);
  });
});

describe('document engine', () => {
  it('normalizes a text PDF with page provenance', async () => {
    const engine = createDocumentEngine({ config: { ocrEnabled: false } });
    const buffer = await createTextPdf();
    const result = await engine.process({
      file: { buffer, filename: 'invoice.pdf', declaredMimeType: 'application/pdf' },
    });

    expect(result.status).toBe('completed');
    expect(result.source.mimeType).toBe('application/pdf');
    expect(result.metadata.pageCount).toBe(1);
    expect(result.text).toContain('INV-1001');
    expect(result.pages[0]?.pageNumber).toBe(1);
    expect(result.pages[0]?.isScanned).toBe(false);
    expect(result.evidence.length).toBeGreaterThan(0);
    expect(result.evidence.some((item) => item.location.pageNumber === 1)).toBe(true);
    await engine.terminate();
  });

  it('extracts DOCX text and tables', async () => {
    const engine = createDocumentEngine({ config: { ocrEnabled: false } });
    const buffer = await createDocx();
    const result = await engine.process({
      file: {
        buffer,
        filename: 'memo.docx',
        declaredMimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      },
    });

    expect(['completed', 'partial']).toContain(result.status);
    expect(result.text).toContain('warehouse throughput');
    expect(result.tables.length).toBeGreaterThan(0);
    await engine.terminate();
  });

  it('runs OCR for image documents', async () => {
    const engine = createDocumentEngine({ config: { ocrEnabled: true } });
    const buffer = await createTextImage('HELLO OCR');
    const result = await engine.process({
      file: { buffer, filename: 'scan.png', declaredMimeType: 'image/png' },
    });

    expect(result.pages[0]?.isScanned).toBe(true);
    expect(result.pages[0]?.ocrApplied).toBe(true);
    expect(result.text.toUpperCase()).toContain('HELLO');
    expect(result.evidence.some((item) => item.source === 'ocr')).toBe(true);
    await engine.terminate();
  });

  it('preserves a failed result for unsupported files', async () => {
    const engine = createDocumentEngine({ config: { ocrEnabled: false } });
    const result = await engine.process({
      file: {
        buffer: Buffer.from('hello'),
        filename: 'readme.txt',
        declaredMimeType: 'text/plain',
      },
    });

    expect(result.status).toBe('failed');
    expect(result.errors.some((error) => error.code === 'UNSUPPORTED_FILE_TYPE')).toBe(true);
    expect(result.processing.stages.some((stage) => stage.name === 'detection')).toBe(true);
    await engine.terminate();
  });
});
