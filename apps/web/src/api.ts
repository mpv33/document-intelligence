import type {
  AiAuditFinding,
  AiAuditRun,
  AiAuditTemplate,
  AiResult,
  ApiSuccess,
  AuditConfig,
  AuditConfigInput,
  AuditReviewStatus,
  AuditRun,
  AuditTemplate,
  DocumentRecord,
  ExtractionFieldSchema,
  FieldRun,
  JobRecord,
  NormalizedDocument,
  SavedPrompt,
} from './types';

/**
 * API origin. Empty in local dev (Vite proxies `/api` to localhost:3001).
 * Set `VITE_API_URL` at build time when the API is hosted elsewhere, e.g. https://api.example.com
 */
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

const API = `${API_BASE}/api/v1`;

/** Full or relative URL for a path under `/api/v1`, e.g. `apiPath('/health')`. */
export function apiPath(path: string): string {
  return `${API}${path}`;
}

/**
 * Absolute API base for code samples shown to developers, e.g. `https://example.com/api/v1`.
 * Uses `VITE_API_URL` when set, otherwise the origin this page is served from.
 */
export function publicApiBase(): string {
  return API_BASE ? `${API_BASE}/api/v1` : `${window.location.origin}/api/v1`;
}

import { DEMO_PDF_URL, handleDemoFetch, isDemoRoute } from './lib/demoApi';

function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (isDemoRoute()) return handleDemoFetch(input, init);
  return fetch(input, { ...init, credentials: 'include' });
}

type ApiFailure = {
  success: false;
  error: { message: string; details?: { issues?: Array<{ path: string; message: string }> } };
};

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as ApiSuccess<T> | ApiFailure;
  if (!response.ok || !payload.success) {
    if (!('error' in payload)) throw new Error('Request failed');
    const issues = payload.error.details?.issues ?? [];
    const detail = issues
      .slice(0, 5)
      .map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message))
      .join('\n');
    throw new Error(detail ? `${payload.error.message}\n${detail}` : payload.error.message);
  }
  return payload.data;
}

export interface IntegrityReport {
  documentId: string;
  sizeBytes: number;
  sha256: string;
  expectedSha256: string;
  valid: boolean;
}

/** Path to the real uploaded file. Pass download=true to force a download. */
export function originalFileUrl(id: string, download = false): string {
  if (isDemoRoute()) return DEMO_PDF_URL;
  return apiPath(`/documents/${id}/file${download ? '?download=1' : ''}`);
}

export async function isOriginalAvailable(id: string): Promise<boolean> {
  const response = await apiFetch(originalFileUrl(id), { method: 'HEAD' });
  return response.ok;
}

export async function verifyDocument(id: string): Promise<IntegrityReport> {
  const response = await apiFetch(apiPath(`/documents/${id}/verify`));
  return parseResponse<IntegrityReport>(response);
}

export interface ApiHealth {
  status: string;
  milestone: string;
  maxSizeBytes: number;
}

export async function getHealth(): Promise<ApiHealth> {
  const response = await apiFetch(apiPath('/health'));
  return parseResponse<ApiHealth>(response);
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  const response = await apiFetch(apiPath('/documents'));
  return parseResponse<DocumentRecord[]>(response);
}

export async function uploadDocument(file: File): Promise<DocumentRecord> {
  const body = new FormData();
  body.append('file', file);
  const response = await apiFetch(apiPath('/documents'), { method: 'POST', body });
  return parseResponse<DocumentRecord>(response);
}

export async function getDocument(id: string): Promise<DocumentRecord> {
  const response = await apiFetch(apiPath(`/documents/${id}`));
  return parseResponse<DocumentRecord>(response);
}

export async function getDocumentResult(id: string): Promise<NormalizedDocument> {
  const response = await apiFetch(apiPath(`/documents/${id}/result`));
  return parseResponse<NormalizedDocument>(response);
}

export async function getDocumentSuggestions(id: string): Promise<import('./types').DocumentSuggestions> {
  const response = await apiFetch(apiPath(`/documents/${encodeURIComponent(id)}/suggestions`));
  return parseResponse(response);
}

export async function deleteDocument(id: string): Promise<void> {
  const response = await apiFetch(apiPath(`/documents/${id}`), { method: 'DELETE' });
  await parseResponse(response);
}

export async function reprocessDocument(id: string): Promise<JobRecord> {
  const response = await apiFetch(apiPath(`/documents/${id}/reprocess`), { method: 'POST' });
  return parseResponse<JobRecord>(response);
}

export async function listJobs(documentId?: string): Promise<JobRecord[]> {
  const query = documentId ? `?documentId=${encodeURIComponent(documentId)}` : '';
  const response = await apiFetch(apiPath(`/jobs${query}`));
  return parseResponse<JobRecord[]>(response);
}

export async function retryJob(jobId: string): Promise<JobRecord> {
  const response = await apiFetch(apiPath(`/jobs/${jobId}/retry`), { method: 'POST' });
  return parseResponse<JobRecord>(response);
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await apiFetch(apiPath(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(response);
}

export function aiSummarize(id: string, focus?: string): Promise<AiResult<unknown>> {
  return postJson(`/ai/documents/${id}/summarize`, focus ? { focus } : {});
}

export function aiClassify(id: string, candidateLabels?: string[]): Promise<AiResult<unknown>> {
  return postJson(`/ai/documents/${id}/classify`, candidateLabels?.length ? { candidateLabels } : {});
}

export function aiQa(id: string, question: string): Promise<AiResult<unknown>> {
  return postJson(`/ai/documents/${id}/qa`, { question });
}

export function aiAnalyze(id: string, instructions?: string): Promise<AiResult<unknown>> {
  return postJson(`/ai/documents/${id}/analyze`, instructions ? { instructions } : {});
}

export function aiExtract(id: string, schema: ExtractionFieldSchema[]): Promise<AiResult<unknown>> {
  return postJson(`/ai/documents/${id}/extract`, { schema });
}

export function aiCompare(documentIds: string[], focus?: string): Promise<AiResult<unknown>> {
  return postJson('/ai/compare', { documentIds, ...(focus ? { focus } : {}) });
}

async function sendJson<T>(method: 'PUT' | 'PATCH', path: string, body: unknown): Promise<T> {
  const response = await apiFetch(apiPath(path), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(response);
}

export async function listAuditTemplates(): Promise<AuditTemplate[]> {
  return parseResponse<AuditTemplate[]>(await apiFetch(apiPath('/audit/templates')));
}

export async function listAuditConfigs(): Promise<AuditConfig[]> {
  return parseResponse<AuditConfig[]>(await apiFetch(apiPath('/audit/configs?limit=200')));
}

export function createAuditConfig(input: unknown): Promise<AuditConfig> {
  return postJson('/audit/configs', input);
}

export function updateAuditConfig(id: string, input: AuditConfigInput, expectedVersion: number): Promise<AuditConfig> {
  return sendJson('PUT', `/audit/configs/${id}`, { ...input, expectedVersion });
}

export function runAudit(documentId: string, configId: string, skipAi: boolean): Promise<AuditRun> {
  return postJson('/audit/runs', { documentId, configId, skipAi });
}

export async function deleteAuditConfig(id: string): Promise<void> {
  await parseResponse(await apiFetch(apiPath(`/audit/configs/${encodeURIComponent(id)}`), { method: 'DELETE' }));
}

export async function listAuditRuns(documentId: string): Promise<AuditRun[]> {
  return parseResponse<AuditRun[]>(await apiFetch(apiPath(`/audit/runs?documentId=${encodeURIComponent(documentId)}&limit=20`)));
}

export function reviewAuditFinding(
  runId: string,
  findingId: string,
  review: { status: AuditReviewStatus; reviewer?: string; note?: string },
): Promise<AuditRun> {
  return sendJson('PATCH', `/audit/runs/${runId}/findings/${encodeURIComponent(findingId)}`, review);
}

export async function listAgentWorkflows(): Promise<import('./types').AgentWorkflowDefinition[]> {
  return parseResponse(await apiFetch(apiPath('/agents/workflows')));
}

export async function listAgentRuns(documentId: string): Promise<import('./types').AgentWorkflowRun[]> {
  return parseResponse(await apiFetch(apiPath(`/agents/runs?documentId=${encodeURIComponent(documentId)}`)));
}

export function startAgentRun(documentId: string, workflowId: string): Promise<import('./types').AgentWorkflowRun> {
  return postJson('/agents/runs', { documentId, workflowId });
}

export function approveAgentRun(
  runId: string,
  payload: { approved: boolean; reviewer?: string; note?: string },
): Promise<import('./types').AgentWorkflowRun> {
  return postJson(`/agents/runs/${encodeURIComponent(runId)}/approve`, payload);
}

export function cancelAgentRun(runId: string): Promise<import('./types').AgentWorkflowRun> {
  return postJson(`/agents/runs/${encodeURIComponent(runId)}/cancel`, {});
}


// Custom fields by prompt

export function runFields(documentId: string, prompt: string): Promise<FieldRun> {
  return postJson(`/documents/${documentId}/fields`, { prompt });
}

export async function listFieldRuns(documentId: string): Promise<FieldRun[]> {
  return parseResponse<FieldRun[]>(await apiFetch(apiPath(`/documents/${documentId}/fields`)));
}

export function reviewFieldValue(
  documentId: string,
  runId: string,
  fieldName: string,
  review: { status: import('./types').FieldReviewStatus; editedValue?: import('./types').PromptFieldValue['value']; note?: string },
): Promise<FieldRun> {
  return sendJson('PATCH', `/documents/${documentId}/fields/${encodeURIComponent(runId)}/values/${encodeURIComponent(fieldName)}`, review);
}

// AI audit

export async function listAiAuditTemplates(): Promise<AiAuditTemplate[]> {
  return parseResponse<AiAuditTemplate[]>(await apiFetch(apiPath('/audit-templates')));
}

export function runAiAudit(documentId: string, input: { instructions?: string; templateId?: string }): Promise<AiAuditRun> {
  return postJson(`/documents/${documentId}/audits`, input);
}

export async function listAiAudits(documentId: string): Promise<AiAuditRun[]> {
  return parseResponse<AiAuditRun[]>(await apiFetch(apiPath(`/documents/${documentId}/audits`)));
}

export function reviewAiAuditFinding(
  runId: string,
  findingId: string,
  decision: { status: NonNullable<AiAuditFinding['review']>['status']; note?: string },
): Promise<AiAuditRun> {
  return sendJson('PATCH', `/audits/${runId}/findings/${findingId}`, decision);
}

// Saved prompts

export async function listSavedPrompts(kind: SavedPrompt['kind']): Promise<SavedPrompt[]> {
  return parseResponse<SavedPrompt[]>(await apiFetch(apiPath(`/saved-prompts?kind=${kind}`)));
}

export function createSavedPrompt(input: { kind: SavedPrompt['kind']; name: string; text: string }): Promise<SavedPrompt> {
  return postJson('/saved-prompts', input);
}

export async function deleteSavedPrompt(id: string): Promise<void> {
  await parseResponse(await apiFetch(apiPath(`/saved-prompts/${id}`), { method: 'DELETE' }));
}
