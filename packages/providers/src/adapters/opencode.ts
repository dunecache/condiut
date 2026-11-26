import { ValidationError } from '@conduit/shared';
import type {
  AdapterCapabilities,
  AdapterStreamEvent,
  ChatInput,
  CompletionResult,
  ConnectionTestResult,
  ProviderAdapter,
} from '@conduit/runtime';
import { createOpenAICompatibleAdapter } from './openai-compatible.js';

/**
 * OpenCode Console gateway adapter. Verified from https://opencode.ai/docs/console/harnesses/ :
 * Console serves OpenAI Chat Completions at /openai/v1/chat/completions and authenticates with
 * `oc_sk_...` keys; Go uses a different base URL and requires a stable x-opencode-session header.
 * Free-tier chat models return 403 to external harnesses — use paid or Go models.
 */
export type OpenCodeProfile = 'console' | 'go' | 'zen';

const BASE_URLS: Record<Exclude<OpenCodeProfile, 'zen'>, string> = {
  console: 'https://opencode.ai/inference',
  go: 'https://opencode.ai/inference/go',
};

export interface OpenCodeConfig {
  profile: OpenCodeProfile;
  apiKey: string;
  sessionId?: string;
  modelIds?: string[];
  /** Zen's public API is unverified; it is disabled unless explicitly enabled. */
  enableZen?: boolean;
  fetch?: typeof globalThis.fetch;
}

/** Thin profile wrapper over the AI SDK OpenAI-compatible adapter. */
export class OpenCodeAdapter implements ProviderAdapter {
  readonly name: string;
  private readonly delegate: ProviderAdapter;

  constructor(private readonly config: OpenCodeConfig) {
    if (config.profile === 'zen' && config.enableZen !== true) {
      throw new ValidationError('OpenCode Zen API is unverified; enableZen is required', {
        details: { profile: config.profile },
      });
    }
    const baseUrl = config.profile === 'zen' ? BASE_URLS.console : BASE_URLS[config.profile];
    this.name = `opencode-${config.profile}`;
    this.delegate = createOpenAICompatibleAdapter({
      name: this.name,
      baseUrl,
      apiKey: config.apiKey,
      headers: {
        'x-opencode-session': config.sessionId ?? 'conduit-default',
        // Console routes through the Chat Completions API path derived from the base URL.
        'x-opencode-profile': config.profile,
      },
      modelIds: config.modelIds,
      fetch: config.fetch,
    });
  }

  capabilities(): AdapterCapabilities {
    return this.delegate.capabilities();
  }

  complete(input: ChatInput, signal?: AbortSignal): Promise<CompletionResult> {
    return this.delegate.complete(input, signal);
  }

  stream(input: ChatInput, signal?: AbortSignal): AsyncIterable<AdapterStreamEvent> {
    return this.delegate.stream(input, signal);
  }

  listModels(): Promise<string[]> {
    return this.delegate.listModels();
  }

  async testConnection(signal?: AbortSignal): Promise<ConnectionTestResult> {
    if (this.config.profile === 'zen') {
      return { ok: false, message: 'OpenCode Zen endpoints are unverified; no fixture exists yet' };
    }
    return this.delegate.testConnection(signal);
  }
}

export function createOpenCodeAdapter(config: OpenCodeConfig): ProviderAdapter {
  return new OpenCodeAdapter(config);
}
