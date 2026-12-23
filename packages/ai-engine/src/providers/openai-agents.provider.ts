import { Agent, run, setDefaultOpenAIKey } from '@openai/agents';
import { AiProviderError, type AiCompletionRequest, type AiCompletionResponse, type AiProvider } from './types';

export interface OpenAiAgentsProviderOptions {
  apiKey: string;
  defaultModel?: string;
}

export class OpenAiAgentsProvider implements AiProvider {
  readonly name = 'openai-agents';
  readonly defaultModel: string;

  constructor(options: OpenAiAgentsProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new AiProviderError('OPENAI_KEY_MISSING', 'OPENAI_API_KEY is required for OpenAiAgentsProvider.', false);
    }
    setDefaultOpenAIKey(options.apiKey.trim());
    this.defaultModel = options.defaultModel ?? 'gpt-4o-mini';
  }

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    const model = request.model ?? this.defaultModel;
    const agent = new Agent({
      name: 'DocumentIntelligenceAgent',
      instructions: request.systemPrompt,
      model,
      modelSettings: {
        temperature: request.temperature ?? 0.1,
        ...(request.maxTokens !== undefined ? { maxTokens: request.maxTokens } : {}),
      },
    });

    try {
      const result = await run(agent, request.userPrompt);
      const rawOutput = result.finalOutput;
      const content = typeof rawOutput === 'string' ? rawOutput : JSON.stringify(rawOutput ?? '');
      if (!content.trim()) {
        throw new AiProviderError('OPENAI_AGENTS_EMPTY_RESPONSE', 'OpenAI Agents SDK returned an empty output.', true);
      }

      const usage = result.state?.usage;
      return {
        content,
        model,
        provider: this.name,
        usage: usage
          ? {
              promptTokens: usage.inputTokens ?? 0,
              completionTokens: usage.outputTokens ?? 0,
              totalTokens: usage.totalTokens ?? (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
            }
          : undefined,
      };
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      const statusCode =
        typeof error === 'object' && error !== null && 'status' in error && typeof (error as { status: unknown }).status === 'number'
          ? (error as { status: number }).status
          : undefined;
      const retryable = statusCode === 429 || (statusCode !== undefined && statusCode >= 500);
      throw new AiProviderError(
        statusCode ? `OPENAI_AGENTS_HTTP_${statusCode}` : 'OPENAI_AGENTS_ERROR',
        error instanceof Error ? error.message : 'OpenAI Agents SDK execution failed.',
        retryable,
        statusCode,
      );
    }
  }
}
