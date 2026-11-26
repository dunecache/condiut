import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  CancellationError,
  ERROR_CODES,
  ProviderAbortedError,
  ProviderAuthError,
  ProviderError,
  ProviderNetworkError,
  ProviderRateLimitError,
  type SerializedError,
} from '@conduit/shared';
import {
  generateText,
  streamText,
  StreamProviderError,
  type LanguageModelUsage,
  type ModelMessage,
} from 'ai';
import type {
  AdapterCapabilities,
  AdapterStreamEvent,
  AdapterUsage,
  ChatInput,
  ChatMessage,
  CompletionResult,
  ConnectionTestResult,
  ProviderAdapter,
} from '@conduit/runtime';

export interface OpenAICompatibleConfig {
  name: string;
  baseUrl: string;
  apiKey?: string;
  headers?: Record<string, string>;
  modelIds?: string[];
  requestConfig?: Record<string, unknown>;
  /** Fixture hook: AI SDK uses this for every HTTP call, so tests need no network. */
  fetch?: typeof globalThis.fetch;
}

function toModelMessages(messages: ChatMessage[]): ModelMessage[] {
  return messages.map((message) => {
    if (message.role === 'system') return { role: 'system', content: message.content };
    if (message.role === 'assistant') return { role: 'assistant', content: message.content };
    if (message.role === 'tool') return { role: 'user', content: `[tool] ${message.content}` };
    return { role: 'user', content: message.content };
  });
}

function fromUsage(usage: LanguageModelUsage): AdapterUsage {
  return {
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
    cachedTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
  };
}

/** Map provider failures onto the M1 error taxonomy (AGENTS.md §7). */
export function mapProviderError(error: unknown): SerializedError {
  if (error instanceof CancellationError) return error.toJSON();
  const status =
    error !== null && typeof error === 'object' && 'statusCode' in error
      ? (error as { statusCode?: number }).statusCode
      : StreamProviderError.isInstance(error)
        ? error.statusCode
        : undefined;
  if (status === 401 || status === 403)
    return new ProviderAuthError('provider rejected the credential').toJSON();
  if (status === 429) return new ProviderRateLimitError('provider rate limit reached').toJSON();
  if (status !== undefined && status >= 500)
    return new ProviderNetworkError('provider server error').toJSON();
  if (error instanceof Error && /abort|cancel/i.test(error.name)) {
    return new ProviderAbortedError('request aborted').toJSON();
  }
  if (error instanceof Error && /fetch|network|ECONN|socket/i.test(error.message)) {
    return new ProviderNetworkError(error.message).toJSON();
  }
  return new ProviderError(
    error instanceof Error ? error.message : 'provider request failed',
  ).toJSON();
}

/** Adapter backed by the Vercel AI SDK. SDK types stay inside this module (ADR-002). */
export class OpenAICompatibleAdapter implements ProviderAdapter {
  readonly name: string;
  private readonly provider: ReturnType<typeof createOpenAICompatible>;

  constructor(private readonly config: OpenAICompatibleConfig) {
    this.name = config.name;
    this.provider = createOpenAICompatible({
      name: config.name,
      baseURL: config.baseUrl,
      apiKey: config.apiKey,
      headers: config.headers,
      includeUsage: true,
      fetch: config.fetch as never,
    });
  }

  capabilities(): AdapterCapabilities {
    return { streaming: true, toolCalling: true, vision: false };
  }

  async complete(input: ChatInput, signal?: AbortSignal): Promise<CompletionResult> {
    try {
      const result = await generateText({
        // Retries are owned by Conduit's retry policy (LB-T3), not the SDK.
        maxRetries: 0,
        model: this.provider.chatModel(input.model),
        messages: toModelMessages(input.messages),
        ...(input.parameters ?? {}),
        ...(input.requestConfig ?? {}),
        ...(this.config.requestConfig ?? {}),
        abortSignal: signal,
      } as never);
      return {
        text: result.text,
        toolCalls: result.toolCalls.map((call) => ({
          id: call.toolCallId,
          name: call.toolName,
          arguments: call.input as Record<string, unknown>,
        })),
        usage: fromUsage(result.usage),
        finishReason: result.finishReason,
      };
    } catch (error) {
      if (signal?.aborted === true) throw new CancellationError();
      throw new ProviderError(mapProviderError(error).message, {
        cause: error,
        details: { code: mapProviderError(error).code },
      });
    }
  }

  async *stream(input: ChatInput, signal?: AbortSignal): AsyncIterable<AdapterStreamEvent> {
    const result = streamText({
      maxRetries: 0,
      model: this.provider.chatModel(input.model),
      messages: toModelMessages(input.messages),
      ...(input.parameters ?? {}),
      ...(input.requestConfig ?? {}),
      ...(this.config.requestConfig ?? {}),
      abortSignal: signal,
    } as never);

    try {
      for await (const part of result.stream) {
        if (part.type === 'text-delta') {
          yield { type: 'text.delta', text: (part as { text: string }).text };
        } else if (part.type === 'tool-input-delta') {
          const delta = part as { id: string; delta: string };
          yield { type: 'toolcall.delta', id: delta.id, argumentsDelta: delta.delta };
        } else if (part.type === 'tool-call') {
          const call = part as { toolCallId: string; toolName: string; input: unknown };
          yield {
            type: 'toolcall.end',
            toolCall: {
              id: call.toolCallId,
              name: call.toolName,
              arguments: call.input as Record<string, unknown>,
            },
          };
        } else if (part.type === 'error') {
          const failure = (part as { error: unknown }).error;
          yield { type: 'error', error: mapProviderError(failure) };
        } else if (part.type === 'abort') {
          yield { type: 'error', error: new CancellationError().toJSON() };
        } else if (part.type === 'finish') {
          yield { type: 'done', finishReason: (part as { finishReason: string }).finishReason };
        }
      }
      const usage = await result.usage;
      yield { type: 'usage', usage: fromUsage(usage) };
    } catch (error) {
      yield {
        type: 'error',
        error:
          signal?.aborted === true ? new CancellationError().toJSON() : mapProviderError(error),
      };
    }
  }

  async listModels(): Promise<string[]> {
    return this.config.modelIds ?? [];
  }

  async testConnection(signal?: AbortSignal): Promise<ConnectionTestResult> {
    const model = this.config.modelIds?.[0];
    if (model === undefined)
      return { ok: false, message: 'no model configured for this connection' };
    try {
      const result = await this.complete(
        {
          model,
          messages: [{ role: 'user', content: 'ping' }],
          parameters: { maxTokens: 1 },
        },
        signal,
      );
      return {
        ok: true,
        message: `connected to ${this.name} using ${model} (${result.finishReason})`,
      };
    } catch (error) {
      return { ok: false, message: mapProviderError(error).message };
    }
  }
}

export function createOpenAICompatibleAdapter(config: OpenAICompatibleConfig): ProviderAdapter {
  return new OpenAICompatibleAdapter(config);
}

export const AI_SDK_ERROR_CODES = ERROR_CODES;
