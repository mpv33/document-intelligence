import type { DetectedFileType, SupportedMimeType } from 'shared-types';
import { DEFAULT_ALLOWED_MIME_TYPES } from 'shared-types';

const EXTENSION_MIME: Record<string, SupportedMimeType> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  gif: 'image/gif',
};

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function extensionOf(filename: string): string | undefined {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.at(-1) : undefined;
}

function looksLikeDocx(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}

export async function detectFileType(
  buffer: Buffer,
  filename: string,
  declaredMimeType?: string,
): Promise<DetectedFileType> {
  // file-type v22 is ESM-only, so load it with a dynamic import from this CJS package.
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(buffer);
  const extension = extensionOf(filename);

  let mimeType = detected?.mime ?? declaredMimeType ?? 'application/octet-stream';

  if (
    (detected?.mime === 'application/zip' || looksLikeDocx(buffer)) &&
    (extension === 'docx' || declaredMimeType === DOCX_MIME)
  ) {
    mimeType = DOCX_MIME;
  }

  if (!detected && extension && EXTENSION_MIME[extension]) {
    mimeType = EXTENSION_MIME[extension];
  }

  const supported = DEFAULT_ALLOWED_MIME_TYPES.includes(mimeType as SupportedMimeType);

  return {
    mimeType,
    extension: detected?.ext ?? extension,
    supported,
  };
}

export function isImageMime(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}
