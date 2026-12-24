import type { AiCompletionRequest, AiCompletionResponse, AiProvider } from './types';
import { mockAnswer, mockAuditEvaluate, mockAuditPlan, mockInterpret, mockSuggest } from './mock-fields';

export class MockAiProvider implements AiProvider {
  readonly name = 'mock';
  readonly defaultModel = 'mock-deterministic-v1';

  async complete(request: AiCompletionRequest): Promise<AiCompletionResponse> {
    const prompt = request.userPrompt;
    const { operation } = request;

    let payload: unknown;

    if (operation === 'field_interpret') {
      payload = mockInterpret(prompt);
    } else if (operation === 'field_answer') {
      payload = mockAnswer(prompt);
    } else if (operation === 'audit_plan') {
      payload = mockAuditPlan(prompt);
    } else if (operation === 'audit_evaluate') {
      payload = mockAuditEvaluate(prompt);
    } else {
      payload = mockSuggest(prompt);
    }

    const content = JSON.stringify(payload);
    return {
      content,
      model: request.model ?? this.defaultModel,
      provider: this.name,
      usage: {
        promptTokens: Math.ceil(prompt.length / 4),
        completionTokens: Math.ceil(content.length / 4),
        totalTokens: Math.ceil((prompt.length + content.length) / 4),
      },
    };
  }
}
