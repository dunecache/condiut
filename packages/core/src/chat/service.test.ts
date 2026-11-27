import { describe, expect, it } from 'vitest';
import { EventBus } from '@conduit/runtime';
import { ProviderAbortedError, ProviderError, type Message } from '@conduit/shared';
import { ChatService } from './service.js';

interface FakeState {
  messages: Message[];
  appends: Array<{ role: string; content: string }>;
  events: Array<{ type: string; payload: unknown }>;
}

function message(id: string, role: Message['role'], content: string): Message {
  return {
    id: id as Message['id'],
    sessionId: 'sess_1' as Message['sessionId'],
    role,
    content,
    metadata: {},
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function harness(options: { history?: Message[]; stream?: (signal: AbortSignal) => Promise<unknown> } = {}) {
  const state: FakeState = { messages: options.history ?? [], appends: [], events: [] };
  const bus = new EventBus();
  void (async () => {
    for await (const event of bus.all()) {
      state.events.push({ type: event.type, payload: event.payload });
    }
  })();
  const sessions = {
    history: async () => [...state.messages],
    appendMessage: async (_sessionId: string, role: Message['role'], content: string) => {
      const created = message(`msg_${state.appends.length + 1}`, role, content);
      state.appends.push({ role, content });
      state.messages.push(created);
      return created;
    },
  };
  const providers = {
    stream: async (
      _input: unknown,
      signal?: AbortSignal,
    ): Promise<{ text: string; toolCalls: unknown[]; usage: { inputTokens: number; outputTokens: number; cachedTokens: number }; finishReason: string }> => {
      if (options.stream !== undefined) await options.stream(signal ?? new AbortController().signal);
      return {
        text: 'assistant answer',
        toolCalls: [],
        usage: { inputTokens: 2, outputTokens: 3, cachedTokens: 0 },
        finishReason: 'stop',
      };
    },
  };
  const service = new ChatService({
    sessions: sessions as never,
    providers: providers as never,
    events: bus,
  });
  return { service, state, bus };
}

describe('ChatService (M9 chat surface)', () => {
  it('persists both turns, streams, and emits lifecycle events', async () => {
    const { service, state } = harness();
    const result = await service.send({
      sessionId: 'sess_1',
      requestId: 'req_1',
      prompt: 'hello',
    });
    expect(result.text).toBe('assistant answer');
    expect(state.appends).toEqual([
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'assistant answer' },
    ]);
    expect(state.events.map((event) => event.type)).toEqual([
      'chat.request.started',
      'chat.request.completed',
    ]);
  });

  it('reuses the user message on retry instead of appending a duplicate', async () => {
    const { service, state } = harness({ history: [message('msg_1', 'user', 'hello')] });
    await service.send({
      sessionId: 'sess_1',
      requestId: 'req_2',
      prompt: 'hello',
      userMessageId: 'msg_1',
    });
    expect(state.appends.filter((entry) => entry.role === 'user')).toHaveLength(0);
    expect(state.messages.filter((entry) => entry.role === 'user')).toHaveLength(1);
  });

  it('cancels an in-flight request and persists no assistant message', async () => {
    let captured: AbortSignal | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const { service, state } = harness({
      stream: (signal) => {
        captured = signal;
        markStarted?.();
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new ProviderAbortedError('aborted')), {
            once: true,
          });
        });
      },
    });
    const pending = service.send({ sessionId: 'sess_1', requestId: 'req_3', prompt: 'hi' });
    await started;
    expect(service.cancel('req_3')).toBe(true);
    expect(captured?.aborted).toBe(true);
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
    expect(state.appends.some((entry) => entry.role === 'assistant')).toBe(false);
    expect(state.events.map((event) => event.type)).toContain('chat.request.cancelled');
  });

  it('reports provider failures as a failed event with a typed error', async () => {
    const { service, state } = harness({
      stream: async () => {
        throw new ProviderError('bad key');
      },
    });
    await expect(
      service.send({ sessionId: 'sess_1', requestId: 'req_4', prompt: 'hi' }),
    ).rejects.toMatchObject({ code: 'provider_auth' });
    expect(state.events.map((event) => event.type)).toContain('chat.request.failed');
    expect(state.appends.some((entry) => entry.role === 'assistant')).toBe(false);
  });

  it('returns false when cancelling an unknown request', () => {
    const { service } = harness();
    expect(service.cancel('missing')).toBe(false);
  });
});
