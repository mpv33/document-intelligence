import type { AiOperation, ExtractionFieldSchema, NormalizedDocument } from 'shared-types';

export interface PromptTemplate {
  name: string;
  version: string;
  operation: AiOperation;
  system: string;
}

const SHARED_RULES = [
  'Return strictly valid JSON matching the requested schema. Do not include markdown fences or commentary.',
  'Only cite evidenceIds that appear verbatim in the EVIDENCE section of the prompt.',
  'Distinguish directly stated facts (kind: "fact") from interpretations or conclusions (kind: "inference").',
].join('\n');

export const PROMPT_REGISTRY: Record<AiOperation, PromptTemplate> = {
  classify: {
    name: 'document-classify',
    version: '1.0.0',
    operation: 'classify',
    system: [
      'Operation: classify',
      'Classify the normalized document into a concise category label with confidence (0..1) and supporting evidenceIds.',
      SHARED_RULES,
      'JSON shape: { "label": string, "confidence": number, "reasoning": string, "categories": [{ "label": string, "confidence": number }], "evidenceIds": string[] }',
    ].join('\n'),
  },
  extract: {
    name: 'document-extract',
    version: '1.0.0',
    operation: 'extract',
    system: [
      'Operation: extract',
      'Extract values for each field in SCHEMA_JSON from the normalized document.',
      'For each field, return { "value": <typed value or null>, "kind": "fact"|"inference", "confidence": number, "evidenceIds": string[] }.',
      'List any required fields that could not be found in "missingRequired".',
      SHARED_RULES,
      'JSON shape: { "fields": Record<string, { "value": any, "kind": "fact"|"inference", "confidence": number, "evidenceIds": string[] }>, "missingRequired": string[] }',
    ].join('\n'),
  },
  summarize: {
    name: 'document-summarize',
    version: '1.0.0',
    operation: 'summarize',
    system: [
      'Operation: summarize',
      'Summarize the normalized document concisely and list key points with evidenceIds.',
      SHARED_RULES,
      'JSON shape: { "summary": string, "keyPoints": [{ "text": string, "kind": "fact"|"inference", "confidence": number, "evidenceIds": string[] }] }',
    ].join('\n'),
  },
  qa: {
    name: 'document-qa',
    version: '1.0.0',
    operation: 'qa',
    system: [
      'Operation: qa',
      'Answer the user question using only the normalized document. Set "grounded" to false if the document does not support an answer.',
      SHARED_RULES,
      'JSON shape: { "answer": string, "grounded": boolean, "statements": [{ "text": string, "kind": "fact"|"inference", "confidence": number, "evidenceIds": string[] }], "evidenceIds": string[] }',
    ].join('\n'),
  },
  compare: {
    name: 'document-compare',
    version: '1.0.0',
    operation: 'compare',
    system: [
      'Operation: compare',
      'Compare the provided normalized documents and highlight similarities and differences with supporting evidenceIds.',
      SHARED_RULES,
      'JSON shape: { "summary": string, "similarities": [{ "text": string, "kind": "fact"|"inference", "confidence": number, "evidenceIds": string[] }], "differences": [{ "text": string, "kind": "fact"|"inference", "confidence": number, "evidenceIds": string[] }] }',
    ].join('\n'),
  },
  analyze: {
    name: 'document-analyze',
    version: '1.0.0',
    operation: 'analyze',
    system: [
      'Operation: analyze',
      'Analyze the normalized document for notable observations, risks, or gaps, labeling each finding as fact or inference with severity (info|low|medium|high).',
      SHARED_RULES,
      'JSON shape: { "overview": string, "findings": [{ "title": string, "detail": string, "kind": "fact"|"inference", "severity": "info"|"low"|"medium"|"high", "evidenceIds": string[] }] }',
    ].join('\n'),
  },
};

const MAX_TEXT_CHARS = 12_000;
const MAX_EVIDENCE_ITEMS = 40;

export function formatDocumentContext(doc: NormalizedDocument, maxTextChars = MAX_TEXT_CHARS): string {
  const evidenceLines = doc.evidence
    .slice(0, MAX_EVIDENCE_ITEMS)
    .map((ev) => {
      const page = ev.location.pageNumber ? ` p.${ev.location.pageNumber}` : '';
      const excerpt = (ev.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 140);
      return `- ${ev.id} [${ev.source}${page}]: ${excerpt}`;
    })
    .join('\n');

  const text = doc.text.length > maxTextChars ? `${doc.text.slice(0, maxTextChars)}\n...[truncated]` : doc.text;

  return [
    `DOCUMENT_ID: ${doc.id}`,
    `FILENAME: ${doc.source.filename}`,
    `MIME_TYPE: ${doc.source.mimeType}`,
    `PAGES: ${doc.pages.length}`,
    doc.metadata.title ? `TITLE: ${doc.metadata.title}` : '',
    '',
    'EVIDENCE:',
    evidenceLines || '(none)',
    '',
    'TEXT:',
    text || '(empty)',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildClassifyPrompt(doc: NormalizedDocument, candidateLabels?: string[]): string {
  const labelsLine =
    candidateLabels && candidateLabels.length > 0
      ? `CANDIDATE_LABELS: ${candidateLabels.join(', ')}\n\n`
      : '';
  return `${labelsLine}DOCUMENT:\n${formatDocumentContext(doc)}`;
}

export function buildExtractPrompt(doc: NormalizedDocument, schema: ExtractionFieldSchema[]): string {
  return `SCHEMA_JSON:\n${JSON.stringify(schema, null, 2)}\n\nDOCUMENT:\n${formatDocumentContext(doc)}`;
}

export function buildSummarizePrompt(doc: NormalizedDocument, focus?: string): string {
  const focusLine = focus ? `FOCUS: ${focus}\n\n` : '';
  return `${focusLine}DOCUMENT:\n${formatDocumentContext(doc)}`;
}

export function buildQaPrompt(doc: NormalizedDocument, question: string): string {
  return `QUESTION: ${question}\n\nDOCUMENT:\n${formatDocumentContext(doc)}`;
}

export function buildComparePrompt(docs: NormalizedDocument[], focus?: string): string {
  const perDocBudget = Math.max(2_500, Math.floor(MAX_TEXT_CHARS / Math.max(1, docs.length)));
  const focusLine = focus ? `FOCUS: ${focus}\n\n` : '';
  const sections = docs
    .map((doc, idx) => `--- DOCUMENT ${idx + 1} ---\n${formatDocumentContext(doc, perDocBudget)}`)
    .join('\n\n');
  return `${focusLine}${sections}`;
}

export function buildAnalyzePrompt(doc: NormalizedDocument, instructions?: string): string {
  const extra = instructions ? `INSTRUCTIONS: ${instructions}\n\n` : '';
  return `${extra}DOCUMENT:\n${formatDocumentContext(doc)}`;
}
