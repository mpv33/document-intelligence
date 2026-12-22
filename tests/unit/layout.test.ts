import { describe, expect, it } from 'vitest';
import { extractPageLayout, tablesFromRawRows } from 'document-engine';
import type { ParsedPage, TextItem } from 'shared-types';

function item(text: string, x: number, y: number, width: number, fontSize = 11): TextItem {
  return { text, fontSize, bbox: { x, y, width, height: 10 } };
}

function page(items: TextItem[]): ParsedPage {
  return { pageNumber: 1, text: '', items, isScannedHint: false };
}

describe('extractPageLayout', () => {
  it('classifies headings, paragraphs, and bulleted lists', () => {
    const layout = extractPageLayout(
      page([
        item('Quarterly Report', 72, 100, 200, 20),
        item('Revenue grew this quarter.', 72, 140, 220),
        item('• Hire two engineers', 72, 170, 180),
      ]),
    );

    expect(layout.blocks.map((block) => block.type)).toEqual(['heading', 'paragraph', 'list']);
    expect(layout.blocks[1]?.text).toBe('Revenue grew this quarter.');
  });

  it('detects a multi-column table from wide gaps between items', () => {
    const layout = extractPageLayout(
      page([
        item('Item', 72, 200, 30),
        item('Qty', 200, 200, 20),
        item('Amount', 320, 200, 40),
        item('Widget', 72, 220, 40),
        item('Two', 200, 220, 20),
        item('40.00', 320, 220, 30),
      ]),
    );

    expect(layout.tables).toHaveLength(1);
    const [table] = layout.tables;
    expect(table?.rows).toBe(2);
    expect(table?.columns).toBe(3);
    expect(table?.cells).toHaveLength(6);
    expect(table?.cells.find((cell) => cell.row === 0 && cell.column === 0)?.text).toBe('Item');
  });

  it('does not report a table for ordinary prose', () => {
    const layout = extractPageLayout(
      page([item('A single line of prose.', 72, 100, 200), item('Another line of prose.', 72, 120, 200)]),
    );

    expect(layout.tables).toHaveLength(0);
  });
});

describe('tablesFromRawRows', () => {
  it('converts raw parser rows into a table with cells', () => {
    const [table] = tablesFromRawRows([
      {
        pageNumber: 3,
        rows: [
          ['Metric', 'Value'],
          ['Orders', '1280'],
        ],
      },
    ]);

    expect(table).toMatchObject({ pageNumber: 3, rows: 2, columns: 2 });
    expect(table?.cells).toHaveLength(4);
  });

  it('returns an empty list when there are no raw tables', () => {
    expect(tablesFromRawRows(undefined)).toEqual([]);
  });
});
