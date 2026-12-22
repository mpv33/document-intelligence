import { randomUUID } from 'node:crypto';
import { unionBoundingBoxes } from '../evidence';
import type {
  ExtractedTable,
  LayoutBlock,
  ParsedPage,
  TableCell,
  TextItem,
} from 'shared-types';

interface Line {
  y: number;
  items: TextItem[];
  text: string;
}

function lineY(item: TextItem): number {
  return item.bbox?.y ?? 0;
}

function groupIntoLines(items: TextItem[]): Line[] {
  const positioned = items.filter((item) => item.text.trim());
  if (positioned.length === 0) {
    return [];
  }

  const sorted = [...positioned].sort((a, b) => lineY(a) - lineY(b) || (a.bbox?.x ?? 0) - (b.bbox?.x ?? 0));
  const lines: Line[] = [];

  for (const item of sorted) {
    const y = lineY(item);
    const current = lines.at(-1);
    const threshold = Math.max(item.bbox?.height ?? 8, 8) * 0.6;
    if (current && Math.abs(current.y - y) <= threshold) {
      current.items.push(item);
      current.items.sort((a, b) => (a.bbox?.x ?? 0) - (b.bbox?.x ?? 0));
      current.text = current.items.map((entry) => entry.text).join(' ').replace(/\s+/g, ' ').trim();
    } else {
      lines.push({
        y,
        items: [item],
        text: item.text.trim(),
      });
    }
  }

  return lines;
}

function classifyBlock(text: string, items: TextItem[]): LayoutBlock['type'] {
  const fontSize = Math.max(...items.map((item) => item.fontSize ?? 0), 0);
  if (fontSize >= 16 || (text.length < 80 && text === text.toUpperCase() && /[A-Z]/.test(text))) {
    return 'heading';
  }
  if (/^(\u2022|\-|\*|\d+\.)\s+/.test(text)) {
    return 'list';
  }
  return 'paragraph';
}

function splitColumns(line: Line): string[] {
  if (line.items.length <= 1) {
    return [line.text];
  }

  const columns: string[] = [];
  let current = line.items[0]?.text ?? '';
  for (let index = 1; index < line.items.length; index += 1) {
    const previous = line.items[index - 1];
    const item = line.items[index];
    const gap =
      (item?.bbox?.x ?? 0) - ((previous?.bbox?.x ?? 0) + (previous?.bbox?.width ?? 0));
    if (gap > 28) {
      columns.push(current.trim());
      current = item?.text ?? '';
    } else {
      current = `${current} ${item?.text ?? ''}`.trim();
    }
  }
  columns.push(current.trim());
  return columns.filter(Boolean);
}

function detectTablesFromLines(pageNumber: number, lines: Line[]): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  let candidate: string[][] = [];

  const flush = () => {
    if (candidate.length >= 2 && candidate.every((row) => row.length >= 2)) {
      const columns = Math.max(...candidate.map((row) => row.length));
      const cells: TableCell[] = [];
      candidate.forEach((row, rowIndex) => {
        row.forEach((text, column) => {
          cells.push({ row: rowIndex, column, text });
        });
      });
      tables.push({
        id: `tbl_${randomUUID()}`,
        pageNumber,
        rows: candidate.length,
        columns,
        cells,
      });
    }
    candidate = [];
  };

  for (const line of lines) {
    const columns = splitColumns(line);
    if (columns.length >= 2) {
      candidate.push(columns);
    } else {
      flush();
    }
  }
  flush();
  return tables;
}

export function tablesFromRawRows(
  rawTables: Array<{ pageNumber: number; rows: string[][] }> | undefined,
): ExtractedTable[] {
  if (!rawTables) {
    return [];
  }

  return rawTables.map((table) => {
    const columns = Math.max(...table.rows.map((row) => row.length), 0);
    const cells: TableCell[] = [];
    table.rows.forEach((row, rowIndex) => {
      row.forEach((text, column) => {
        cells.push({ row: rowIndex, column, text });
      });
    });
    return {
      id: `tbl_${randomUUID()}`,
      pageNumber: table.pageNumber,
      rows: table.rows.length,
      columns,
      cells,
    };
  });
}

export interface PageLayout {
  pageNumber: number;
  blocks: LayoutBlock[];
  tables: ExtractedTable[];
}

export function extractPageLayout(page: ParsedPage): PageLayout {
  const lines = groupIntoLines(page.items);
  const blocks: LayoutBlock[] = [];

  if (lines.length === 0 && page.text.trim()) {
    for (const paragraph of page.text.split(/\n{2,}|\n/).map((part) => part.trim()).filter(Boolean)) {
      blocks.push({
        id: `blk_${randomUUID()}`,
        type: classifyBlock(paragraph, []),
        text: paragraph,
      });
    }
  }

  for (const line of lines) {
    const boxes = line.items.map((item) => item.bbox).filter((box): box is NonNullable<typeof box> => Boolean(box));
    blocks.push({
      id: `blk_${randomUUID()}`,
      type: classifyBlock(line.text, line.items),
      text: line.text,
      bbox: unionBoundingBoxes(boxes),
    });
  }

  return {
    pageNumber: page.pageNumber,
    blocks,
    tables: detectTablesFromLines(page.pageNumber, lines),
  };
}

export function extractDocumentLayout(
  pages: ParsedPage[],
  rawTables?: Array<{ pageNumber: number; rows: string[][] }>,
): PageLayout[] {
  const layouts = pages.map((page) => extractPageLayout(page));
  const structuredTables = tablesFromRawRows(rawTables);

  for (const table of structuredTables) {
    const layout = layouts.find((entry) => entry.pageNumber === table.pageNumber);
    if (layout) {
      layout.tables = [...layout.tables, table];
      layout.blocks.push({
        id: `blk_${randomUUID()}`,
        type: 'table',
        text: table.cells.map((cell) => cell.text).join(' | '),
      });
    }
  }

  return layouts;
}
