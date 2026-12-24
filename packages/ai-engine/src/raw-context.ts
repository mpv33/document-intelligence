import type { ExtractedTable, NormalizedDocument } from 'shared-types';

export interface RawContextBlock {
  evidenceId: string | null;
  type: string;
  text: string;
}

export interface RawContextTable {
  evidenceId: string | null;
  rows: string[][];
}

export interface RawContextPage {
  pageNumber: number;
  blocks: RawContextBlock[];
  tables: RawContextTable[];
}

export interface RawContext {
  document: {
    id: string;
    filename: string;
    mimeType: string;
    pageCount: number;
    metadata: Record<string, unknown>;
  };
  pages: RawContextPage[];
}

export interface RawContextResult {
  json: string;
  trimmed: boolean;
}

export const DEFAULT_RAW_CONTEXT_CHARS = 40_000;
const MAX_BLOCK_CHARS = 2_000;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'which', 'are', 'was', 'were', 'all', 'any',
  'get', 'give', 'show', 'list', 'find', 'extract', 'into', 'must', 'should', 'have', 'has', 'their', 'there',
  'document', 'value', 'values', 'field', 'fields',
]);

function tableRows(table: ExtractedTable): string[][] {
  const rows: string[][] = Array.from({ length: table.rows }, () => Array.from({ length: table.columns }, () => ''));
  for (const cell of table.cells) {
    if (cell.row < table.rows && cell.column < table.columns) {
      rows[cell.row]![cell.column] = cell.text.replace(/\s+/g, ' ').trim();
    }
  }
  return rows.filter((row) => row.some((value) => value.length > 0));
}

export function buildRawContext(doc: NormalizedDocument): RawContext {
  const pages: RawContextPage[] = doc.pages.map((page) => {
    const blocks: RawContextBlock[] = page.blocks
      .filter((block) => block.text.trim().length > 0 && block.type !== 'table')
      .map((block) => ({
        evidenceId: block.evidenceId ?? null,
        type: block.type,
        text: block.text.trim().slice(0, MAX_BLOCK_CHARS),
      }));
    if (blocks.length === 0 && page.text.trim()) {
      blocks.push({ evidenceId: page.evidenceIds[0] ?? null, type: 'paragraph', text: page.text.trim().slice(0, MAX_BLOCK_CHARS) });
    }
    const tables = page.tables.map((table) => ({ evidenceId: table.evidenceId ?? null, rows: tableRows(table) }));
    return { pageNumber: page.pageNumber, blocks, tables };
  });

  if (pages.length === 0 && doc.text.trim()) {
    pages.push({
      pageNumber: 1,
      blocks: [{ evidenceId: doc.evidence[0]?.id ?? null, type: 'paragraph', text: doc.text.trim().slice(0, MAX_BLOCK_CHARS) }],
      tables: [],
    });
  }

  return {
    document: {
      id: doc.id,
      filename: doc.source.filename,
      mimeType: doc.source.mimeType,
      pageCount: doc.pages.length,
      metadata: { ...doc.metadata },
    },
    pages,
  };
}

function queryTerms(query: string): string[] {
  return Array.from(
    new Set(
      query
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((term) => term.length > 2 && !STOPWORDS.has(term)),
    ),
  );
}

function score(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  return terms.reduce((total, term) => total + (lower.includes(term) ? 1 : 0), 0);
}

/**
 * Serializes the extracted document for the LLM. When it exceeds the budget,
 * the blocks and tables most relevant to `query` are kept (in reading order)
 * and `trimmed` is set so the caller can tell the user.
 */
export function formatRawContext(
  doc: NormalizedDocument,
  query: string,
  maxChars = DEFAULT_RAW_CONTEXT_CHARS,
): RawContextResult {
  const context = buildRawContext(doc);
  const full = JSON.stringify(context);
  if (full.length <= maxChars) return { json: full, trimmed: false };

  const terms = queryTerms(query);
  type Item = { page: number; index: number; kind: 'block' | 'table'; size: number; score: number; order: number };
  const items: Item[] = [];
  let order = 0;
  context.pages.forEach((page, pageIdx) => {
    page.blocks.forEach((block, index) => {
      items.push({ page: pageIdx, index, kind: 'block', size: JSON.stringify(block).length + 1, score: score(block.text, terms), order: order++ });
    });
    page.tables.forEach((table, index) => {
      const text = table.rows.map((row) => row.join(' ')).join(' ');
      items.push({ page: pageIdx, index, kind: 'table', size: JSON.stringify(table).length + 1, score: score(text, terms), order: order++ });
    });
  });

  const skeleton = JSON.stringify({ ...context, pages: context.pages.map((p) => ({ ...p, blocks: [], tables: [] })) });
  let budget = maxChars - skeleton.length;
  const keep = new Set<string>();
  for (const item of [...items].sort((a, b) => b.score - a.score || a.order - b.order)) {
    if (item.size > budget) continue;
    budget -= item.size;
    keep.add(`${item.page}:${item.kind}:${item.index}`);
  }

  const pages = context.pages
    .map((page, pageIdx) => ({
      pageNumber: page.pageNumber,
      blocks: page.blocks.filter((_, index) => keep.has(`${pageIdx}:block:${index}`)),
      tables: page.tables.filter((_, index) => keep.has(`${pageIdx}:table:${index}`)),
    }))
    .filter((page) => page.blocks.length > 0 || page.tables.length > 0);

  return { json: JSON.stringify({ ...context, pages }), trimmed: true };
}
