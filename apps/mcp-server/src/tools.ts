import { Buffer } from 'node:buffer';
import type { DocumentIntelligenceClient } from 'document-intelligence-sdk';

export type ToolScope = 'read' | 'write';

export interface ToolDefinition {
  name: string;
  description: string;
  /** `read` tools only fetch data. `write` tools create, run, or change something. */
  scope: ToolScope;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
  };
  run: (client: DocumentIntelligenceClient, args: Record<string, unknown>) => Promise<unknown>;
}

const MAX_RESULT_CHARS = 200_000;

const str = (description: string) => ({ type: 'string', description });
const optStr = (description: string) => ({ type: 'string', description });

function requireString(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`"${key}" is required and must be a non-empty string.`);
  }
  return value;
}

function optionalString(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** Every tool the MCP server can expose. Read-only mode filters out `write` tools. */
export const TOOLS: ToolDefinition[] = [
  {
    name: 'list_documents',
    description: 'List uploaded documents, newest first, with their processing status.',
    scope: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 20 },
        offset: { type: 'integer', minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
    run: async (client, args) => {
      const limit = typeof args.limit === 'number' ? args.limit : 20;
      const offset = typeof args.offset === 'number' ? args.offset : 0;
      return client.documents.list({ limit, offset });
    },
  },
  {
    name: 'get_document',
    description: 'Get a document record (status, filename, page count) by ID.',
    scope: 'read',
    inputSchema: { type: 'object', properties: { documentId: str('Document ID, e.g. doc_…') }, required: ['documentId'], additionalProperties: false },
    run: (client, args) => client.documents.get(requireString(args, 'documentId')),
  },
  {
    name: 'get_document_result',
    description: 'Get the normalized result of a processed document: pages, text blocks, tables, and evidence IDs used for citations.',
    scope: 'read',
    inputSchema: { type: 'object', properties: { documentId: str('Document ID') }, required: ['documentId'], additionalProperties: false },
    run: (client, args) => client.documents.result(requireString(args, 'documentId')),
  },
  {
    name: 'upload_document',
    description: 'Upload a PDF, DOCX, or image (up to 5 MB) from base64 content. Returns the document record; processing continues in the background.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        filename: str('File name with extension, e.g. invoice.pdf'),
        contentBase64: str('File bytes encoded as base64'),
        mimeType: optStr('MIME type, e.g. application/pdf. Optional.'),
      },
      required: ['filename', 'contentBase64'],
      additionalProperties: false,
    },
    run: (client, args) => {
      const bytes = Buffer.from(requireString(args, 'contentBase64'), 'base64');
      return client.documents.upload(bytes, requireString(args, 'filename'), optionalString(args, 'mimeType'));
    },
  },
  {
    name: 'extract_fields',
    description:
      'Extract custom fields from a processed document using a plain-language prompt, e.g. "invoice number, vendor, total and due date". ' +
      'Returns the fields the prompt was interpreted into and a value for each, answered only from the extracted document, with evidence IDs. Values not in the document are null with a reason.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        documentId: str('Document ID'),
        prompt: str('What to extract, in plain language (max 2000 characters)'),
      },
      required: ['documentId', 'prompt'],
      additionalProperties: false,
    },
    run: (client, args) => client.documents.fields(requireString(args, 'documentId'), requireString(args, 'prompt')),
  },
  {
    name: 'run_audit',
    description:
      'Audit a processed document against plain-language instructions, e.g. "Total must equal subtotal plus tax. Due date must be after the invoice date." ' +
      'Or pass templateId: invoice, contract or document-quality. Returns a checklist with passed/failed/not_applicable results, severities, explanations, evidence IDs and an overall outcome (passed, needs_review, failed). Arithmetic and date checks are computed by code.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        documentId: str('Document ID'),
        instructions: optStr('Audit instructions in plain language (max 6000 characters)'),
        templateId: { type: 'string', enum: ['invoice', 'contract', 'document-quality'], description: 'Starter instructions to use when instructions are not given' },
      },
      required: ['documentId'],
      additionalProperties: false,
    },
    run: (client, args) => {
      const instructions = optionalString(args, 'instructions');
      const templateId = optionalString(args, 'templateId');
      if (!instructions && !templateId) throw new Error('Provide "instructions" or "templateId".');
      return client.audits.run(requireString(args, 'documentId'), { instructions, templateId });
    },
  },
  {
    name: 'get_audit',
    description: 'Get an audit run by runId, or the most recent audit runs for a document by documentId, including findings and reviewer decisions.',
    scope: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        runId: optStr('Audit run ID, e.g. aud_…'),
        documentId: optStr('Document ID, to list its recent audit runs'),
      },
      additionalProperties: false,
    },
    run: (client, args) => {
      const runId = optionalString(args, 'runId');
      if (runId) return client.audits.get(runId);
      const documentId = optionalString(args, 'documentId');
      if (documentId) return client.audits.list(documentId, { limit: 5 });
      throw new Error('Provide "runId" or "documentId".');
    },
  },
];

/** Tools visible under the given restrictions. Read-only mode hides every write tool. */
export function visibleTools(options: { readOnly: boolean }): ToolDefinition[] {
  return TOOLS.filter((tool) => !options.readOnly || tool.scope === 'read');
}

/** Serializes a tool result for the model, truncating very large payloads with a clear marker. */
export function serializeResult(value: unknown): string {
  const text = JSON.stringify(value, null, 2) ?? 'null';
  if (text.length <= MAX_RESULT_CHARS) return text;
  return `${text.slice(0, MAX_RESULT_CHARS)}\n\n[truncated: ${text.length - MAX_RESULT_CHARS} more characters. Narrow the request, for example by asking for a single page.]`;
}
