import type { IngestedFile, ParsedDocument } from 'shared-types';
import { parseDocx } from './docx-parser';
import { parseImage } from './image-parser';
import { isImageMime } from './mime';
import { parsePdf } from './pdf-parser';

export interface DocumentParser {
  readonly mimeTypes: string[];
  parse(file: IngestedFile, mimeType: string): Promise<ParsedDocument>;
}

export class PdfParser implements DocumentParser {
  readonly mimeTypes = ['application/pdf'];

  parse(file: IngestedFile): Promise<ParsedDocument> {
    return parsePdf(file.buffer);
  }
}

export class DocxParser implements DocumentParser {
  readonly mimeTypes = [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

  parse(file: IngestedFile): Promise<ParsedDocument> {
    return parseDocx(file.buffer);
  }
}

export class ImageParser implements DocumentParser {
  readonly mimeTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/tiff', 'image/gif'];

  parse(file: IngestedFile, mimeType: string): Promise<ParsedDocument> {
    return parseImage(file.buffer, mimeType);
  }
}

export class ParserRegistry {
  constructor(private readonly parsers: DocumentParser[]) {}

  resolve(mimeType: string): DocumentParser | undefined {
    return this.parsers.find((parser) => parser.mimeTypes.includes(mimeType));
  }
}

export function createDefaultParserRegistry(): ParserRegistry {
  return new ParserRegistry([new PdfParser(), new DocxParser(), new ImageParser()]);
}

export async function parseDocument(
  file: IngestedFile,
  mimeType: string,
  registry = createDefaultParserRegistry(),
): Promise<ParsedDocument> {
  const parser = registry.resolve(mimeType);
  if (!parser) {
    throw new Error(`No parser registered for MIME type ${mimeType}`);
  }
  if (isImageMime(mimeType) && !(parser instanceof ImageParser)) {
    return parseImage(file.buffer, mimeType);
  }
  return parser.parse(file, mimeType);
}
