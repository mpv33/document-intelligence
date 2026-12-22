import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx';
import sharp from 'sharp';

export async function createTextPdf(text = 'Invoice INV-1001 for Acme Corp'): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Sample Invoice');
  pdf.setAuthor('Document Core Tests');
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x: 72, y: 700, size: 18, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText('Item          Qty          Amount', { x: 72, y: 640, size: 12, font });
  page.drawText('Widget        2            40.00', { x: 72, y: 620, size: 12, font });
  const bytes = await pdf.save();
  return Buffer.from(bytes);
}

export async function createDocx(): Promise<Buffer> {
  const document = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text: 'Quarterly Operations Memo', bold: true })],
          }),
          new Paragraph('This document describes warehouse throughput.'),
          new Table({
            rows: [
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Metric')] }),
                  new TableCell({ children: [new Paragraph('Value')] }),
                ],
              }),
              new TableRow({
                children: [
                  new TableCell({ children: [new Paragraph('Orders')] }),
                  new TableCell({ children: [new Paragraph('1280')] }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBuffer(document);
}

export async function createTextImage(text = 'SCANNED PAGE 42'): Promise<Buffer> {
  const svg = `
    <svg width="800" height="240" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="white"/>
      <text x="40" y="140" font-size="48" font-family="Arial" fill="black">${text}</text>
    </svg>
  `;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
