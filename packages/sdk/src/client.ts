import type {
  AgentWorkflowDefinition,
  AiAuditFindingReview,
  AiAuditRun,
  AiAuditTemplate,
  AgentWorkflowRun,
  ApiKeyRecord,
  ApiKeyScope,
  ApiKeyUsage,
  AuditRun,
  CreatedApiKey,
  CreatedWebhookEndpoint,
  DocumentRecord,
  DocumentSuggestions,
  FieldReviewStatus,
  FieldRun,
  FieldValueReview,
  JobRecord,
  NormalizedDocument,
  PlatformEventType,
  WebhookDeliveryRecord,
  WebhookEndpointRecord,
} from 'shared-types';
import { DocumentIntelligenceError } from './errors';

export interface ClientOptions {
  /** API root, e.g. `https://di.example.com/api/v1`. */
  baseUrl: string;
  /** API key (`dik_live_…`) for document, AI, audit, agent, and webhook calls. */
  apiKey?: string;
  /** Operator admin token for `developer.keys` and `developer.usage`. */
  adminToken?: string;
  /** Retries for GET requests and rate-limited calls. Default 2. */
  maxRetries?: number;
  /** Base backoff in ms when no `Retry-After` is sent. Default 300. */
  retryBaseMs?: number;
  /** Per-request timeout in ms. Default 60 000. */
  timeoutMs?: number;
  /** Custom fetch, for tests or proxies. */
  fetch?: typeof fetch;
}

type Query = Record<string, string | number | boolean | undefined>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  form?: FormData;
  admin?: boolean;
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
}

export interface WaitOptions {
  timeoutMs?: number;
  intervalMs?: number;
}

const TERMINAL_DOCUMENT_STATES = new Set(['completed', 'partial', 'failed']);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class DocumentIntelligenceClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  readonly documents: DocumentsApi;
  readonly jobs: JobsApi;
  readonly ai: AiApi;
  readonly audit: AuditApi;
  readonly audits: AuditsApi;
  readonly agents: AgentsApi;
  readonly webhooks: WebhooksApi;
  readonly developer: DeveloperApi;

  constructor(private readonly options: ClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = options.fetch ?? fetch;
    this.documents = new DocumentsApi(this);
    this.jobs = new JobsApi(this);
    this.ai = new AiApi(this);
    this.audit = new AuditApi(this);
    this.audits = new AuditsApi(this);
    this.agents = new AgentsApi(this);
    this.webhooks = new WebhooksApi(this);
    this.developer = new DeveloperApi(this);
  }

  /** @internal Shared by the resource classes. Unwraps the `{ success, data }` envelope. */
  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { data } = await this.send<T>(path, options);
    return data;
  }

  /** @internal Like `request`, but also returns the `X-Total-Count` header for list endpoints. */
  async requestWithTotal<T>(path: string, options: RequestOptions = {}): Promise<{ data: T; total: number }> {
    const { data, headers } = await this.send<T>(path, options);
    return { data, total: Number(headers.get('x-total-count') ?? (Array.isArray(data) ? data.length : 0)) };
  }

  private async send<T>(path: string, options: RequestOptions): Promise<{ data: T; headers: Headers }> {
    const method = options.method ?? 'GET';
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    // Admin routes take the operator token when configured, and otherwise fall back to an admin-scoped key.
    const headers: Record<string, string> = {};
    if (options.admin && this.options.adminToken) {
      headers['X-Admin-Token'] = this.options.adminToken;
    } else if (this.options.apiKey) {
      headers.Authorization = `Bearer ${this.options.apiKey}`;
    }

    let body: string | FormData | undefined;
    if (options.form) {
      body = options.form;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const maxRetries = this.options.maxRetries ?? 2;
    const retryBase = this.options.retryBaseMs ?? 300;
    // Only idempotent reads are retried on server errors. Everything is retried on 429, because a rate-limited request never ran.
    const canRetryServerErrors = method === 'GET';

    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers,
          body,
          signal: AbortSignal.timeout(this.options.timeoutMs ?? 60_000),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Network request failed';
        if (canRetryServerErrors && attempt < maxRetries) {
          await sleep(retryBase * 2 ** attempt);
          continue;
        }
        throw new DocumentIntelligenceError(message, 0, 'NETWORK_ERROR');
      }

      const payload = (await response.json().catch(() => undefined)) as Envelope<T> | undefined;
      if (response.ok && payload?.success) {
        return { data: payload.data as T, headers: response.headers };
      }

      const error = new DocumentIntelligenceError(
        payload?.error?.message ?? `Request failed with HTTP ${response.status}`,
        response.status,
        payload?.error?.code ?? 'HTTP_ERROR',
        payload?.error?.details,
      );
      const shouldRetry = response.status === 429 || (canRetryServerErrors && response.status >= 500);
      if (shouldRetry && attempt < maxRetries) {
        const retryAfter = Number(response.headers.get('retry-after'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : retryBase * 2 ** attempt);
        continue;
      }
      throw error;
    }
  }
}

class Resource {
  constructor(protected readonly client: DocumentIntelligenceClient) {}
}

export class DocumentsApi extends Resource {
  /** Uploads a file. Duplicate content returns the existing document. */
  async upload(file: Blob | ArrayBuffer | Uint8Array, filename: string, mimeType?: string): Promise<DocumentRecord> {
    const blob = file instanceof Blob ? file : new Blob([file], { type: mimeType ?? 'application/octet-stream' });
    const form = new FormData();
    form.append('file', blob, filename);
    return this.client.request<DocumentRecord>('/documents', { method: 'POST', form });
  }

  list(query: { limit?: number; offset?: number } = {}): Promise<{ data: DocumentRecord[]; total: number }> {
    return this.client.requestWithTotal<DocumentRecord[]>('/documents', { query });
  }

  get(id: string): Promise<DocumentRecord> {
    return this.client.request<DocumentRecord>(`/documents/${encodeURIComponent(id)}`);
  }

  /** The canonical NormalizedDocument (pages, blocks, tables, evidence IDs). */
  result(id: string): Promise<NormalizedDocument> {
    return this.client.request<NormalizedDocument>(`/documents/${encodeURIComponent(id)}/result`);
  }

  reprocess(id: string): Promise<JobRecord> {
    return this.client.request<JobRecord>(`/documents/${encodeURIComponent(id)}/reprocess`, { method: 'POST' });
  }

  /**
   * Custom fields from a plain-language prompt, answered only from the extracted JSON.
   * Each value cites evidence IDs; values not in the document are null with a reason.
   */
  fields(id: string, prompt: string): Promise<FieldRun> {
    return this.client.request<FieldRun>(`/documents/${encodeURIComponent(id)}/fields`, {
      method: 'POST',
      body: { prompt },
    });
  }

  /** Previous field runs for a document, newest first. */
  fieldRuns(id: string, query: { limit?: number } = {}): Promise<FieldRun[]> {
    return this.client.request<FieldRun[]>(`/documents/${encodeURIComponent(id)}/fields`, { query });
  }

  /** Approves, edits, or rejects one extracted value (human-in-the-loop review). */
  reviewField(
    id: string,
    runId: string,
    fieldName: string,
    decision: { status: FieldReviewStatus; editedValue?: FieldValueReview['editedValue']; note?: string },
  ): Promise<FieldRun> {
    return this.client.request<FieldRun>(
      `/documents/${encodeURIComponent(id)}/fields/${encodeURIComponent(runId)}/values/${encodeURIComponent(fieldName)}`,
      { method: 'PATCH', body: decision },
    );
  }

  /** AI-generated field and audit prompt suggestions tailored to this document. */
  suggestions(id: string): Promise<DocumentSuggestions> {
    return this.client.request<DocumentSuggestions>(`/documents/${encodeURIComponent(id)}/suggestions`);
  }

  /** Re-hashes the stored original and compares it with the checksum recorded at processing time. */
  verify(id: string): Promise<{ documentId: string; sizeBytes: number; sha256: string; expectedSha256: string; valid: boolean }> {
    return this.client.request(`/documents/${encodeURIComponent(id)}/verify`);
  }

  /** Polls until the document reaches `completed`, `partial`, or `failed`, or the timeout expires. */
  async waitForDocument(id: string, options: WaitOptions = {}): Promise<DocumentRecord> {
    const deadline = Date.now() + (options.timeoutMs ?? 120_000);
    const interval = options.intervalMs ?? 1000;
    for (;;) {
      const record = await this.get(id);
      if (TERMINAL_DOCUMENT_STATES.has(record.status)) return record;
      if (Date.now() >= deadline) {
        throw new DocumentIntelligenceError(`Document ${id} is still ${record.status} after the timeout.`, 408, 'WAIT_TIMEOUT');
      }
      await sleep(interval);
    }
  }
}

export class JobsApi extends Resource {
  list(query: { documentId?: string; status?: string; limit?: number; offset?: number } = {}): Promise<JobRecord[]> {
    return this.client.request<JobRecord[]>('/jobs', { query });
  }

  retry(id: string): Promise<JobRecord> {
    return this.client.request<JobRecord>(`/jobs/${encodeURIComponent(id)}/retry`, { method: 'POST' });
  }
}

export class AiApi extends Resource {
  classify(documentId: string, body: { candidateLabels?: string[]; model?: string } = {}): Promise<unknown> {
    return this.post(documentId, 'classify', body);
  }

  extract(documentId: string, body: { schema: Array<{ name: string; type: string; description?: string; required?: boolean }>; model?: string }): Promise<unknown> {
    return this.post(documentId, 'extract', body);
  }

  summarize(documentId: string, body: { focus?: string; model?: string } = {}): Promise<unknown> {
    return this.post(documentId, 'summarize', body);
  }

  qa(documentId: string, body: { question: string; model?: string }): Promise<unknown> {
    return this.post(documentId, 'qa', body);
  }

  analyze(documentId: string, body: { instructions?: string; model?: string } = {}): Promise<unknown> {
    return this.post(documentId, 'analyze', body);
  }

  compare(body: { documentIds: string[]; focus?: string; model?: string }): Promise<unknown> {
    return this.client.request('/ai/compare', { method: 'POST', body });
  }

  private post(documentId: string, operation: string, body: unknown): Promise<unknown> {
    return this.client.request(`/ai/documents/${encodeURIComponent(documentId)}/${operation}`, { method: 'POST', body });
  }
}

export class AuditApi extends Resource {
  templates(): Promise<unknown[]> {
    return this.client.request('/audit/templates');
  }

  listConfigs(query: { limit?: number; offset?: number } = {}): Promise<unknown[]> {
    return this.client.request('/audit/configs', { query });
  }

  createConfig(body: unknown): Promise<unknown> {
    return this.client.request('/audit/configs', { method: 'POST', body });
  }

  /** Runs a versioned audit config against a processed document. */
  run(body: { documentId: string; configId: string; configVersion?: number; fields?: Record<string, unknown>; skipAi?: boolean }): Promise<AuditRun> {
    return this.client.request<AuditRun>('/audit/runs', { method: 'POST', body });
  }

  getRun(id: string): Promise<AuditRun> {
    return this.client.request<AuditRun>(`/audit/runs/${encodeURIComponent(id)}`);
  }

  reviewFinding(runId: string, findingId: string, body: { status: 'open' | 'confirmed' | 'dismissed' | 'resolved'; reviewer?: string; note?: string }): Promise<unknown> {
    return this.client.request(`/audit/runs/${encodeURIComponent(runId)}/findings/${encodeURIComponent(findingId)}`, { method: 'PATCH', body });
  }
}

/** AI-powered audits from plain-language instructions. */
export class AuditsApi extends Resource {
  /** Runs an audit. Pass `instructions`, a starter `templateId`, or both (instructions win). */
  run(documentId: string, input: { instructions?: string; templateId?: string }): Promise<AiAuditRun> {
    return this.client.request<AiAuditRun>(`/documents/${encodeURIComponent(documentId)}/audits`, {
      method: 'POST',
      body: input,
    });
  }

  /** Audit runs for a document, newest first. */
  list(documentId: string, query: { limit?: number } = {}): Promise<AiAuditRun[]> {
    return this.client.request<AiAuditRun[]>(`/documents/${encodeURIComponent(documentId)}/audits`, { query });
  }

  get(runId: string): Promise<AiAuditRun> {
    return this.client.request<AiAuditRun>(`/audits/${encodeURIComponent(runId)}`);
  }

  /** Accepts or dismisses a finding; the run's outcome is recomputed. */
  review(
    runId: string,
    findingId: string,
    decision: { status: AiAuditFindingReview['status']; note?: string },
  ): Promise<AiAuditRun> {
    return this.client.request<AiAuditRun>(
      `/audits/${encodeURIComponent(runId)}/findings/${encodeURIComponent(findingId)}`,
      { method: 'PATCH', body: decision },
    );
  }

  /** Starter instructions: invoice, contract, document quality. */
  templates(): Promise<AiAuditTemplate[]> {
    return this.client.request<AiAuditTemplate[]>('/audit-templates');
  }
}

export class AgentsApi extends Resource {
  workflows(): Promise<AgentWorkflowDefinition[]> {
    return this.client.request('/agents/workflows');
  }

  start(body: { documentId: string; workflowId: string; auditConfigId?: string; extractionSchema?: unknown[] }): Promise<AgentWorkflowRun> {
    return this.client.request<AgentWorkflowRun>('/agents/runs', { method: 'POST', body });
  }

  get(runId: string): Promise<AgentWorkflowRun> {
    return this.client.request<AgentWorkflowRun>(`/agents/runs/${encodeURIComponent(runId)}`);
  }

  list(query: { documentId?: string } = {}): Promise<AgentWorkflowRun[]> {
    return this.client.request<AgentWorkflowRun[]>('/agents/runs', { query });
  }

  /** Approves or rejects a run paused at a human checkpoint. */
  approve(runId: string, body: { approved: boolean; reviewer?: string; note?: string }): Promise<AgentWorkflowRun> {
    return this.client.request<AgentWorkflowRun>(`/agents/runs/${encodeURIComponent(runId)}/approve`, { method: 'POST', body });
  }

  cancel(runId: string): Promise<AgentWorkflowRun> {
    return this.client.request<AgentWorkflowRun>(`/agents/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' });
  }

  /** Polls until the run finishes, fails, is cancelled, or pauses for approval. */
  async waitForRun(runId: string, options: WaitOptions = {}): Promise<AgentWorkflowRun> {
    const deadline = Date.now() + (options.timeoutMs ?? 300_000);
    const interval = options.intervalMs ?? 1000;
    for (;;) {
      const run = await this.get(runId);
      if (['completed', 'failed', 'cancelled', 'waiting_approval'].includes(run.status)) return run;
      if (Date.now() >= deadline) {
        throw new DocumentIntelligenceError(`Agent run ${runId} is still ${run.status} after the timeout.`, 408, 'WAIT_TIMEOUT');
      }
      await sleep(interval);
    }
  }
}

export class WebhooksApi extends Resource {
  events(): Promise<{ events: PlatformEventType[] }> {
    return this.client.request('/webhooks/events');
  }

  list(): Promise<WebhookEndpointRecord[]> {
    return this.client.request<WebhookEndpointRecord[]>('/webhooks');
  }

  /** Registers an endpoint. The returned `secret` is shown once; store it to verify signatures. */
  create(body: { url: string; events?: Array<PlatformEventType | '*'> }): Promise<CreatedWebhookEndpoint> {
    return this.client.request<CreatedWebhookEndpoint>('/webhooks', { method: 'POST', body });
  }

  delete(id: string): Promise<{ id: string; deleted: boolean }> {
    return this.client.request(`/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  test(id: string): Promise<WebhookDeliveryRecord> {
    return this.client.request<WebhookDeliveryRecord>(`/webhooks/${encodeURIComponent(id)}/test`, { method: 'POST' });
  }

  deliveries(id: string, limit?: number): Promise<WebhookDeliveryRecord[]> {
    return this.client.request<WebhookDeliveryRecord[]>(`/webhooks/${encodeURIComponent(id)}/deliveries`, { query: { limit } });
  }
}

export class DeveloperApi extends Resource {
  /** Identity of the current credential. Works with any valid API key. */
  me(): Promise<{ authenticated: boolean; kind: string; keyId: string | null; scopes: ApiKeyScope[] }> {
    return this.client.request('/me');
  }

  readonly keys = {
    list: (): Promise<ApiKeyRecord[]> => this.client.request('/developer/keys', { admin: true }),
    create: (body: { name: string; scopes: ApiKeyScope[] }): Promise<CreatedApiKey> =>
      this.client.request('/developer/keys', { method: 'POST', body, admin: true }),
    revoke: (id: string): Promise<ApiKeyRecord> =>
      this.client.request(`/developer/keys/${encodeURIComponent(id)}`, { method: 'DELETE', admin: true }),
    rotate: (id: string): Promise<CreatedApiKey> =>
      this.client.request(`/developer/keys/${encodeURIComponent(id)}/rotate`, { method: 'POST', admin: true }),
  };

  usage(days?: number): Promise<ApiKeyUsage[]> {
    return this.client.request('/developer/usage', { query: { days }, admin: true });
  }
}
