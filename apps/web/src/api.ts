import type { ApiSuccess, DocumentRecord, NormalizedDocument } from './types';

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as ApiSuccess<T> | { success: false; error: { message: string } };
  if (!response.ok || !payload.success) {
    const message = 'error' in payload ? payload.error.message : 'Request failed';
    throw new Error(message);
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
  return `/api/v1/documents/${id}/file${download ? '?download=1' : ''}`;
}

export async function isOriginalAvailable(id: string): Promise<boolean> {
  const response = await fetch(originalFileUrl(id), { method: 'HEAD' });
  return response.ok;
}

export async function verifyDocument(id: string): Promise<IntegrityReport> {
  const response = await fetch(`/api/v1/documents/${id}/verify`);
  return parseResponse<IntegrityReport>(response);
}

export interface ApiHealth {
  status: string;
  milestone: string;
  maxSizeBytes: number;
}

export async function getHealth(): Promise<ApiHealth> {
  const response = await fetch('/api/v1/health');
  return parseResponse<ApiHealth>(response);
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  const response = await fetch('/api/v1/documents');
  return parseResponse<DocumentRecord[]>(response);
}

export async function uploadDocument(file: File): Promise<DocumentRecord> {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch('/api/v1/documents', { method: 'POST', body });
  return parseResponse<DocumentRecord>(response);
}

export async function getDocument(id: string): Promise<DocumentRecord> {
  const response = await fetch(`/api/v1/documents/${id}`);
  return parseResponse<DocumentRecord>(response);
}

export async function getDocumentResult(id: string): Promise<NormalizedDocument> {
  const response = await fetch(`/api/v1/documents/${id}/result`);
  return parseResponse<NormalizedDocument>(response);
}

export async function deleteDocument(id: string): Promise<void> {
  const response = await fetch(`/api/v1/documents/${id}`, { method: 'DELETE' });
  await parseResponse(response);
}
