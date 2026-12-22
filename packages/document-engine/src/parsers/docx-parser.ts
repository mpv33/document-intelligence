import mammoth from 'mammoth';
import type { DocumentMetadata, ParsedDocument } from 'shared-types';

function extractTables(html: string): string[][][] {
  const tables: string[][][] = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];

  for (const tableHtml of tableMatches) {
    const rows: string[][] = [];
    const rowMatches = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    for (const rowHtml of rowMatches) {
      const cells = [...rowHtml.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) =>
        (match[1] ?? '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/g, ' ')
          .replace(/&amp;/g, '&')
          .replace(/\s+/g, ' ')
          .trim(),
      );
      if (cells.length > 0) {
        rows.push(cells);
      }
    }
    if (rows.length > 0) {
      tables.push(rows);
    }
  }

  return tables;
}

export async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  const [textResult, htmlResult] = await Promise.all([
    mammoth.extractRawText({ buffer }),
    mammoth.convertToHtml({ buffer }),
  ]);

  const text = textResult.value.trim();
  const tables = extractTables(htmlResult.value);
  const warnings = [...textResult.messages, ...htmlResult.messages].map((message) => ({
    code: 'DOCX_PARSER_MESSAGE',
    message: message.message,
    stage: 'parsing',
  }));

  const metadata: DocumentMetadata = {
    pageCount: 1,
    format: 'docx',
  };

  return {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    metadata,
    pages: [
      {
        pageNumber: 1,
        text,
        items: text
          .split(/\n+/)
          .filter(Boolean)
          .map((line) => ({ text: line })),
        isScannedHint: false,
      },
    ],
    rawTables: tables.map((rows) => ({ pageNumber: 1, rows })),
    warnings,
  };
}
