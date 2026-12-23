import type { AiOperation, AiUsage } from 'shared-types';

export interface AiCompletionRequest {
  operation: AiOperation;
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface AiCompletionResponse {
  content: string;
  model: string;
  provider: string;
  usage?: AiUsage;
}

export class AiProviderError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly retryable = false,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface AiProvider {
  readonly name: string;
  readonly defaultModel: string;
  complete(request: AiCompletionRequest): Promise<AiCompletionResponse>;
}
