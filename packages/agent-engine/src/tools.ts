import type { AgentToolCallTrace } from 'shared-types';

export type AgentToolHandler<TInput = Record<string, unknown>, TOutput = unknown> = (
  input: TInput,
) => Promise<TOutput>;

export interface RegisteredTool {
  name: string;
  description: string;
  deterministic: boolean;
  handler: AgentToolHandler<Record<string, unknown>, unknown>;
}

/**
 * Controlled tool registry. Agents can only access platform capabilities through
 * approved tools registered here — never by touching repositories or databases directly.
 */
export class ToolRegistry {
  private readonly tools = new Map<string, RegisteredTool>();

  register(tool: RegisteredTool): this {
    this.tools.set(tool.name, tool);
    return this;
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): Array<Pick<RegisteredTool, 'name' | 'description' | 'deterministic'>> {
    return [...this.tools.values()].map(({ name, description, deterministic }) => ({
      name,
      description,
      deterministic,
    }));
  }

  async invoke<TOutput = unknown>(
    name: string,
    input: Record<string, unknown>,
    traces: AgentToolCallTrace[],
  ): Promise<TOutput> {
    const tool = this.tools.get(name);
    if (!tool) {
      const error = `Tool "${name}" is not registered or not permitted.`;
      traces.push({ tool: name, status: 'failed', durationMs: 0, inputSummary: summarizeInput(input), error });
      throw new Error(error);
    }

    const started = Date.now();
    try {
      const output = (await tool.handler(input)) as TOutput;
      const durationMs = Date.now() - started;
      traces.push({
        tool: name,
        status: 'succeeded',
        durationMs,
        inputSummary: summarizeInput(input),
        outputRef: summarizeOutputRef(output),
      });
      return output;
    } catch (err) {
      const durationMs = Date.now() - started;
      const message = err instanceof Error ? err.message : String(err);
      traces.push({
        tool: name,
        status: 'failed',
        durationMs,
        inputSummary: summarizeInput(input),
        error: message,
      });
      throw err;
    }
  }
}

function summarizeInput(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (typeof v === 'string' && v.length > 80) out[k] = `${v.slice(0, 77)}...`;
    else if (Array.isArray(v)) out[k] = `[${v.length} items]`;
    else out[k] = v;
  }
  return out;
}

function summarizeOutputRef(output: unknown): string | undefined {
  if (!output || typeof output !== 'object') return undefined;
  const rec = output as Record<string, unknown>;
  if (typeof rec.id === 'string') return rec.id;
  if (rec.execution && typeof rec.execution === 'object') {
    const exec = rec.execution as Record<string, unknown>;
    if (typeof exec.executionId === 'string') return exec.executionId;
  }
  return undefined;
}
