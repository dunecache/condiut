import { ProviderAbortedError, ProviderError, type ProviderConnection } from '@conduit/shared';
import {
  createOpenAICompatibleAdapter,
  ProviderRegistry,
  type CredentialVault,
} from '@conduit/providers';
import {
  UsageTracker,
  publishAdapterStream,
  type AdapterStreamEvent,
  type ChatInput,
  type CompletionResult,
  type ConnectionTestResult,
  type EventBus,
  type ProviderAdapter,
} from '@conduit/runtime';
import type { ConduitDatabase } from '@conduit/persistence';

export interface ProviderRuntimeOptions {
  dataDir: string;
  events: EventBus;
  fetch?: typeof globalThis.fetch;
  vault?: CredentialVault;
  /** Override adapter construction per provider type (fixtures, OpenCode profiles, tests). */
  adapterFactory?: (
    connection: ProviderConnection,
    options: ProviderRuntimeOptions,
  ) => ProviderAdapter;
}

export interface ProviderChatInput extends Omit<ChatInput, 'model'> {
  connectionId?: string;
  providerType?: string;
  model?: string;
  sessionId?: string;
  runId?: string;
}

/** Minimal provider-facing services consumed through the API (no agent loop in M2). */
export class ProviderService {
  private readonly tracker: UsageTracker;

  constructor(
    private readonly registry: ProviderRegistry,
    optionsDb: ConduitDatabase,
    private readonly options: ProviderRuntimeOptions,
  ) {
    this.tracker = new UsageTracker(optionsDb);
  }

  async adapterFor(
    input: ProviderChatInput,
  ): Promise<{ adapter: ProviderAdapter; connection: ProviderConnection }> {
    const connection =
      input.connectionId !== undefined
        ? await this.registry.getConnection(input.connectionId)
        : ((await this.registry.defaultConnection(input.providerType ?? 'openai-compatible')) ??
          (await this.registry.listConnections()).find(
            (candidate) => candidate.status === 'active',
          ));
    if (connection === undefined) throw new ProviderError('no provider connection is configured');
    const apiKey =
      connection.credentialRef !== undefined && this.options.vault !== undefined
        ? await this.options.vault.get(connection.credentialRef)
        : undefined;
    const factory =
      this.options.adapterFactory ??
      ((candidate) =>
        createOpenAICompatibleAdapter({
          name: candidate.name,
          baseUrl: candidate.baseUrl ?? 'http://localhost/v1',
          apiKey,
          headers: candidate.requestConfig['headers'] as Record<string, string> | undefined,
          modelIds: candidate.modelIds,
          requestConfig: candidate.requestConfig,
          fetch: this.options.fetch,
        }));
    return { adapter: factory(connection, this.options), connection };
  }

  async complete(input: ProviderChatInput): Promise<CompletionResult> {
    const { adapter, connection } = await this.adapterFor(input);
    const model = input.model ?? connection.modelIds[0] ?? 'default';
    const started = Date.now();
    try {
      const result = await adapter.complete({
        model,
        messages: input.messages,
        parameters: input.parameters,
        requestConfig: input.requestConfig,
      });
      await this.tracker.record({
        sessionId: input.sessionId ?? 'sess_unbound',
        connectionId: connection.id,
        model,
        runId: input.runId,
        usage: result.usage,
        durationMs: Date.now() - started,
      });
      return result;
    } catch (cause) {
      if (input.sessionId !== undefined) {
        // Abort is represented distinctly in the error taxonomy; usage is still attributed.
        const error = cause instanceof Error ? cause : new ProviderError('provider request failed');
        if (error.name === 'AbortError') throw new ProviderAbortedError('request aborted');
      }
      throw cause;
    }
  }

  async stream(input: ProviderChatInput, signal?: AbortSignal): Promise<CompletionResult> {
    const { adapter, connection } = await this.adapterFor(input);
    const model = input.model ?? connection.modelIds[0] ?? 'default';
    const started = Date.now();
    let usage: CompletionResult['usage'] = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
    let text = '';
    const toolCalls: CompletionResult['toolCalls'] = [];
    let finishReason = 'stop';

    const tap = async function* (
      events: AsyncIterable<AdapterStreamEvent>,
    ): AsyncIterableIterator<AdapterStreamEvent> {
      for await (const event of events) {
        if (event.type === 'text.delta') text += event.text;
        else if (event.type === 'toolcall.end') toolCalls.push(event.toolCall);
        else if (event.type === 'usage') usage = event.usage;
        else if (event.type === 'done') finishReason = event.finishReason;
        yield event;
      }
    };

    await publishAdapterStream(
      tap(
        adapter.stream(
          {
            model,
            messages: input.messages,
            parameters: input.parameters,
            requestConfig: input.requestConfig,
          },
          signal,
        ),
      ),
      {
        sessionId: input.sessionId ?? 'sess_unbound',
        connectionId: connection.id,
        bus: this.options.events,
      },
    );
    await this.tracker.record({
      sessionId: input.sessionId ?? 'sess_unbound',
      connectionId: connection.id,
      model,
      runId: input.runId,
      usage,
      durationMs: Date.now() - started,
    });
    return { text, toolCalls, usage, finishReason };
  }

  async testConnection(connectionId: string, signal?: AbortSignal): Promise<ConnectionTestResult> {
    const connection = await this.registry.getConnection(connectionId);
    const { adapter } = await this.adapterFor({ connectionId, messages: [] });
    return adapter.testConnection(signal).then((result) => ({
      ok: result.ok,
      message: result.ok
        ? `${connection.name}: ${result.message}`
        : `${connection.name}: ${result.message}`,
    }));
  }
}
