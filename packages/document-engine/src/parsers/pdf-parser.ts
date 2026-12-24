import type { DocumentMetadata, ParsedDocument, ParsedPage, TextItem } from 'shared-types';

type PdfJs = typeof import('pdfjs-dist');

async function loadPdfJs(): Promise<PdfJs> {
  if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
    // @ts-expect-error pdfjs-dist does not ship type declarations for pdf.worker.mjs
    (globalThis as Record<string, unknown>).pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  }
  return import('pdfjs-dist/legacy/build/pdf.mjs') as Promise<PdfJs>;
}

function toIsoDate(value: unknown): string | undefined {
  if (!value) {
    return undefined;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
  }
  return undefined;
}

export async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  });

  const pdf = await loadingTask.promise;
  const info = await pdf.getMetadata().catch(() => undefined);
  const rawInfo = (info?.info ?? {}) as Record<string, unknown>;

  const pages: ParsedPage[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    const items: TextItem[] = [];
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | undefined;

    for (const raw of content.items) {
      if (!('str' in raw)) {
        continue;
      }
      const transform = raw.transform ?? [1, 0, 0, 1, 0, 0];
      const x = transform[4] ?? 0;
      const y = transform[5] ?? 0;
      const fontSize = Math.abs(transform[3] ?? raw.height ?? 0);
      const width = raw.width ?? 0;
      const height = raw.height ?? fontSize;

      items.push({
        text: raw.str,
        fontSize,
        fontName: raw.fontName,
        bbox: {
          x,
          y: viewport.height - y - height,
          width,
          height,
        },
      });

      if (lastY !== undefined && Math.abs(y - lastY) > 2) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim());
        }
        currentLine = raw.str;
      } else {
        currentLine += `${currentLine && !currentLine.endsWith(' ') && !raw.str.startsWith(' ') ? ' ' : ''}${raw.str}`;
      }
      lastY = y;
    }

    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    const text = lines.join('\n').trim();
    pages.push({
      pageNumber,
      width: viewport.width,
      height: viewport.height,
      text,
      items,
      isScannedHint: text.replace(/\s+/g, '').length < 24,
    });
  }

  const metadata: DocumentMetadata = {
    title: typeof rawInfo.Title === 'string' ? rawInfo.Title : undefined,
    author: typeof rawInfo.Author === 'string' ? rawInfo.Author : undefined,
    subject: typeof rawInfo.Subject === 'string' ? rawInfo.Subject : undefined,
    creator: typeof rawInfo.Creator === 'string' ? rawInfo.Creator : undefined,
    producer: typeof rawInfo.Producer === 'string' ? rawInfo.Producer : undefined,
    createdAt: toIsoDate(rawInfo.CreationDate),
    modifiedAt: toIsoDate(rawInfo.ModDate),
    pageCount: pdf.numPages,
    format: 'pdf',
    extra: {
      pdfVersion: rawInfo.PDFFormatVersion,
    },
  };

  await pdf.destroy();

  return {
    mimeType: 'application/pdf',
    metadata,
    pages,
    warnings: [],
  };
}

export async function renderPdfPage(
  buffer: Buffer,
  pageNumber: number,
  scale = 2,
): Promise<Buffer> {
  const pdfjs = await loadPdfJs();
  const { createCanvas } = await import('@napi-rs/canvas');

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  });
  const pdf = await loadingTask.promise;
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext('2d');

  await page.render({
    canvasContext: context as never,
    viewport,
  }).promise;

  const png = canvas.toBuffer('image/png');
  await pdf.destroy();
  return png;
}
