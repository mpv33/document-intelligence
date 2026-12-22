import sharp from 'sharp';
import type { DocumentMetadata, ParsedDocument } from 'shared-types';

export async function parseImage(buffer: Buffer, mimeType: string): Promise<ParsedDocument> {
  const image = sharp(buffer, { failOn: 'none' });
  const metadata = await image.metadata();
  const png = await image.png().toBuffer();

  const documentMetadata: DocumentMetadata = {
    pageCount: 1,
    format: metadata.format,
    extra: {
      width: metadata.width,
      height: metadata.height,
      space: metadata.space,
      hasAlpha: metadata.hasAlpha,
      density: metadata.density,
    },
  };

  return {
    mimeType,
    metadata: documentMetadata,
    pages: [
      {
        pageNumber: 1,
        width: metadata.width,
        height: metadata.height,
        text: '',
        items: [],
        isScannedHint: true,
        imageBuffer: png,
      },
    ],
    warnings: [],
  };
}
