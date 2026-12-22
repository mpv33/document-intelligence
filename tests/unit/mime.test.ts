import { describe, expect, it } from 'vitest';
import { detectFileType } from 'document-engine';
import { createDocx, createTextImage, createTextPdf } from '../helpers';

describe('detectFileType', () => {
  it('detects a PDF from its content', async () => {
    const detected = await detectFileType(await createTextPdf(), 'invoice.pdf');
    expect(detected).toMatchObject({ mimeType: 'application/pdf', supported: true });
  });

  it('detects a PNG from its content even when the filename is misleading', async () => {
    const detected = await detectFileType(await createTextImage(), 'scan.bin');
    expect(detected).toMatchObject({ mimeType: 'image/png', supported: true });
  });

  it('detects a DOCX container when named .docx', async () => {
    const detected = await detectFileType(await createDocx(), 'memo.docx');
    expect(detected).toMatchObject({
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      supported: true,
    });
  });

  it('falls back to the file extension when the content is not recognized', async () => {
    const detected = await detectFileType(Buffer.from('not a real image'), 'scan.png');
    expect(detected).toMatchObject({ mimeType: 'image/png', supported: true });
  });

  it('marks unknown content with an unknown extension as unsupported', async () => {
    const detected = await detectFileType(Buffer.from('plain text'), 'notes.txt');
    expect(detected.supported).toBe(false);
  });
});
