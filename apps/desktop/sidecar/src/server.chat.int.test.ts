import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// The desktop Vitest project has no @conduit/* aliases and the prebuilt `dist` core predates the
// desktop chat service. Import the live composition root source directly so AC-04 exercises the
// real `chat.send` path; the shape below is exactly what `@conduit/api` exposes to the sidecar.
import { createConduitCore } from '../../../../packages/core/src/index.js';
import { startSidecar, type SidecarHandle } from './server.js';
import type { ConduitApiLike, ConduitEventEnvelope } from './types.js';

/** Zero-network OpenAI-compatible streaming fixture: two deltas, usage, then `[DONE]`. */
function fakeFetch(): typeof globalThis.fetch {
  return async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    if (body.stream !== true) return new Response('streaming required', { status: 400 });

    const chunk = (delta: Record<string, unknown>, finishReason: string | null = null): string =>
      `data: ${JSON.stringify({
        id: 'chatcmpl-fixture',
        object: 'chat.completion.chunk',
        created: 1_760_000_000,
        model: 'gpt-5',
        choices: [{ index: 0, delta, finish_reason: finishReason }],
      })}\n\n`;

    const stream = [
      chunk({ role: 'assistant', content: 'Hello' }),
      chunk({ content: ' world' }),
      chunk({}, 'stop'),
      'data: {"id":"chatcmpl-fixture","object":"chat.completion.chunk","choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\n',
      'data: [DONE]\n\n',
    ].join('');
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
    });
  };
}

interface CallReply {
  ok: boolean;
  result?: unknown;
  error?: { message?: string };
}

async function call(
  base: string,
  service: string,
  method: string,
  args: Record<string, unknown>,
): Promise<CallReply> {
  const response = await fetch(`${base}/call`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ service, method, args }),
  });
  return (await response.json()) as CallReply;
}

/** Read SSE frames until the completed event for this session arrives (or the deadline passes). */
async function collectSse(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  sessionId: string,
  timeoutMs = 3_000,
): Promise<ConduitEventEnvelope[]> {
  const collected: ConduitEventEnvelope[] = [];
  const decoder = new TextDecoder();
  let buffer = '';
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<true>((resolve) => {
      timer = setTimeout(() => resolve(true), Math.max(1, deadline - Date.now()));
    });
    const next = await Promise.race([reader.read(), timedOut]);
    if (timer !== undefined) clearTimeout(timer);
    if (next === true || next.done) break;

    buffer += decoder.decode(next.value, { stream: true });
    let separator = buffer.indexOf('\n\n');
    while (separator >= 0) {
      const frame = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      const line = frame.split('\n').find((part) => part.startsWith('data: '));
      if (line !== undefined) collected.push(JSON.parse(line.slice(6)) as ConduitEventEnvelope);
      separator = buffer.indexOf('\n\n');
    }
    if (
      collected.some(
        (envelope) =>
          envelope.type === 'chat.request.completed' &&
          (envelope.payload as { sessionId?: string }).sessionId === sessionId,
      )
    ) {
      break;
    }
  }
  return collected;
}

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

describe('sidecar chat.send against a real core (AC-04)', () => {
  it(
    'persists the fixture turn and streams started/delta/completed envelopes',
    async () => {
      const dataDir = mkdtempSync(join(tmpdir(), 'conduit-desktop-chat-'));
      created.push(dataDir);
      let sidecar: SidecarHandle | undefined;
      let controller: AbortController | undefined;
      let eventsReader: ReadableStreamDefaultReader<Uint8Array> | undefined;

      try {
        sidecar = await startSidecar({
          dataDir,
          createCore: ({ dataDir: dir }) => {
            const core = createConduitCore({ dataDir: dir, fetch: fakeFetch() });
            return {
              services: core.services as unknown as Record<string, Record<string, unknown>>,
              events: core.eventStream,
              close: async () => core.close(),
            } satisfies ConduitApiLike;
          },
        });
        const base = `http://127.0.0.1:${sidecar.port}`;

        controller = new AbortController();
        const response = await fetch(`${base}/events`, { signal: controller.signal });
        expect(response.headers.get('content-type')).toContain('text/event-stream');
        eventsReader = response.body?.getReader();
        expect(eventsReader).toBeDefined();
        const reader = eventsReader as ReadableStreamDefaultReader<Uint8Array>;

        const definitionReply = await call(base, 'definitions', 'create', {
          type: 'openai-compatible',
          name: 'Fixture',
        });
        expect(definitionReply.ok).toBe(true);
        const definition = definitionReply.result as { id: string };

        const connectionReply = await call(base, 'providers', 'create', {
          providerDefinitionId: definition.id,
          name: 'fixture',
          baseUrl: 'https://fixture.example/v1',
          modelIds: ['gpt-5'],
          isDefault: true,
          requestConfig: {},
        });
        expect(connectionReply.ok).toBe(true);
        const connection = connectionReply.result as { id: string };

        // Core seeds `agent_desktop`, so a plain chat session needs no extra agent fixture.
        const sessionReply = await call(base, 'sessions', 'create', {
          agentId: 'agent_desktop',
          label: 'Fixture chat',
        });
        expect(sessionReply.ok).toBe(true);
        const session = sessionReply.result as { id: string };

        const sendReply = await call(base, 'chat', 'send', {
          sessionId: session.id,
          requestId: 'req_int_1',
          prompt: 'hello',
          connectionId: connection.id,
          model: 'gpt-5',
        });
        expect(sendReply.ok).toBe(true);
        const result = sendReply.result as { text: string; messageId?: string };
        expect(result.text).toBe('Hello world');
        expect(result.messageId).toMatch(/^msg_/);

        const envelopes = await collectSse(reader, session.id);
        const ofType = (type: string): ConduitEventEnvelope[] =>
          envelopes.filter((envelope) => envelope.type === type);
        expect(ofType('chat.request.started').length).toBeGreaterThan(0);
        expect(ofType('stream.text.delta').length).toBeGreaterThan(0);
        expect(ofType('chat.request.completed').length).toBeGreaterThan(0);
        const streamed = ofType('stream.text.delta')
          .map((envelope) => (envelope.payload as { text?: string }).text ?? '')
          .join('');
        expect(streamed).toBe('Hello world');

        const historyReply = await call(base, 'sessions', 'history', { id: session.id });
        expect(historyReply.ok).toBe(true);
        expect(
          (historyReply.result as Array<{ role: string; content: string }>).map(
            (message) => [message.role, message.content],
          ),
        ).toEqual([
          ['user', 'hello'],
          ['assistant', 'Hello world'],
        ]);
      } finally {
        controller?.abort();
        if (eventsReader !== undefined) await eventsReader.cancel().catch(() => undefined);
        await sidecar?.close();
      }
    },
    20_000,
  );
});
