import type { SerializedError } from '@conduit/shared';

/**
 * UI-independent provider contract (ADR-002). AI SDK types never appear here and never
 * cross the package boundary — adapters translate into these types.
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}

export interface ChatInput {
  model: string;
  messages: ChatMessage[];
  parameters?: Record<string, unknown>;
  requestConfig?: Record<string, unknown>;
}

export interface AdapterToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface AdapterUsage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

export interface CompletionResult {
  text: string;
  toolCalls: AdapterToolCall[];
  usage: AdapterUsage;
  finishReason: string;
}

export type AdapterStreamEvent =
  | { type: 'text.delta'; text: string }
  | { type: 'toolcall.delta'; id: string; argumentsDelta: string }
  | { type: 'toolcall.end'; toolCall: AdapterToolCall }
  | { type: 'usage'; usage: AdapterUsage }
  | { type: 'error'; error: SerializedError }
  | { type: 'done'; finishReason: string };

export interface AdapterCapabilities {
  streaming: boolean;
  toolCalling: boolean;
  vision: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface ProviderAdapter {
  readonly name: string;
  capabilities(): AdapterCapabilities;
  complete(input: ChatInput, signal?: AbortSignal): Promise<CompletionResult>;
  stream(input: ChatInput, signal?: AbortSignal): AsyncIterable<AdapterStreamEvent>;
  listModels(): Promise<string[]>;
  testConnection(signal?: AbortSignal): Promise<ConnectionTestResult>;
}
