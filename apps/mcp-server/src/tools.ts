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
    name: 'whoami',
    description: 'Show which API key the server is using and its scopes.',
    scope: 'read',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: (client) => client.developer.me(),
  },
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
    name: 'classify_document',
    description: 'Classify a document (for example invoice, resume, contract). Every statement is grounded to evidence IDs.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        documentId: str('Document ID'),
        candidateLabels: { type: 'array', items: { type: 'string' }, description: 'Optional labels to choose from' },
      },
      required: ['documentId'],
      additionalProperties: false,
    },
    run: (client, args) =>
      client.ai.classify(requireString(args, 'documentId'), {
        candidateLabels: Array.isArray(args.candidateLabels) ? (args.candidateLabels as string[]) : undefined,
      }),
  },
  {
    name: 'summarize_document',
    description: 'Summarize a document, optionally focusing on a topic. Returns grounded statements with evidence IDs.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: { documentId: str('Document ID'), focus: optStr('Optional focus, e.g. "payment terms"') },
      required: ['documentId'],
      additionalProperties: false,
    },
    run: (client, args) => client.ai.summarize(requireString(args, 'documentId'), { focus: optionalString(args, 'focus') }),
  },
  {
    name: 'ask_document',
    description: 'Ask a question about one document. The answer cites evidence IDs from the document.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: { documentId: str('Document ID'), question: str('Question to answer from the document') },
      required: ['documentId', 'question'],
      additionalProperties: false,
    },
    run: (client, args) => client.ai.qa(requireString(args, 'documentId'), { question: requireString(args, 'question') }),
  },
  {
    name: 'run_audit',
    description: 'Run a saved audit config against a processed document. Returns the decision, rule results, and findings.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        documentId: str('Document ID'),
        configId: str('Audit config ID, e.g. acfg_…'),
        skipAi: { type: 'boolean', description: 'Skip AI-assisted rules (deterministic only)' },
      },
      required: ['documentId', 'configId'],
      additionalProperties: false,
    },
    run: (client, args) =>
      client.audit.run({
        documentId: requireString(args, 'documentId'),
        configId: requireString(args, 'configId'),
        skipAi: typeof args.skipAi === 'boolean' ? args.skipAi : undefined,
      }),
  },
  {
    name: 'start_agent_workflow',
    description: 'Start a built-in agent workflow (for example document review with a human approval checkpoint) on a document.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        documentId: str('Document ID'),
        workflowId: str('Workflow ID from list_agent_workflows'),
        auditConfigId: optStr('Audit config for workflows that run audits'),
      },
      required: ['documentId', 'workflowId'],
      additionalProperties: false,
    },
    run: (client, args) =>
      client.agents.start({
        documentId: requireString(args, 'documentId'),
        workflowId: requireString(args, 'workflowId'),
        auditConfigId: optionalString(args, 'auditConfigId'),
      }),
  },
  {
    name: 'list_agent_workflows',
    description: 'List the built-in agent workflows and their steps.',
    scope: 'read',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: (client) => client.agents.workflows(),
  },
  {
    name: 'get_agent_run',
    description: 'Get an agent run: status, step traces, tool calls, and any pending approval.',
    scope: 'read',
    inputSchema: { type: 'object', properties: { runId: str('Run ID, e.g. agrun_…') }, required: ['runId'], additionalProperties: false },
    run: (client, args) => client.agents.get(requireString(args, 'runId')),
  },
  {
    name: 'approve_agent_run',
    description: 'Approve or reject an agent run that is waiting at a human checkpoint. Approval resumes the run.',
    scope: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        runId: str('Run ID'),
        approved: { type: 'boolean', description: 'true to approve, false to reject' },
        reviewer: optStr('Reviewer name for the audit trail'),
        note: optStr('Optional note'),
      },
      required: ['runId', 'approved'],
      additionalProperties: false,
    },
    run: (client, args) => {
      if (typeof args.approved !== 'boolean') throw new Error('"approved" must be true or false.');
      return client.agents.approve(requireString(args, 'runId'), {
        approved: args.approved,
        reviewer: optionalString(args, 'reviewer'),
        note: optionalString(args, 'note'),
      });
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
