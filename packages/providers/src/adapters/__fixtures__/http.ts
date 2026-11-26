/** Recorded-style HTTP fixtures for the OpenAI Chat Completions protocol. Zero network. */
export type FixtureMode = 'complete' | 'stream' | 'tool-stream' | 'auth-error' | 'rate-limit';

export interface FixtureFetch {
  fetch: typeof globalThis.fetch;
  calls: Array<{ url: string; body: Record<string, unknown>; headers: Record<string, string> }>;
}

const chunk = (delta: Record<string, unknown>, finishReason: string | null = null) =>
  `data: ${JSON.stringify({
    id: 'chatcmpl-fixture',
    object: 'chat.completion.chunk',
    created: 1_760_000_000,
    model: 'gpt-5',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`;

export function createFixtureFetch(mode: FixtureMode): FixtureFetch {
  const calls: FixtureFetch['calls'] = [];
  const fetchImpl: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url, body, headers });

    if (mode === 'auth-error') {
      return new Response(JSON.stringify({ error: { message: 'invalid_api_key' } }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (mode === 'rate-limit') {
      return new Response(JSON.stringify({ error: { message: 'rate_limited' } }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (body.stream === true) {
      const events =
        mode === 'tool-stream'
          ? [
              chunk({
                role: 'assistant',
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_1',
                    type: 'function',
                    function: { name: 'lookup', arguments: '{"q":' },
                  },
                ],
              }),
              chunk({ tool_calls: [{ index: 0, function: { arguments: '"a"}' } }] }),
              chunk({}, 'tool_calls'),
            ]
          : [
              chunk({ role: 'assistant', content: 'Hello' }),
              chunk({ content: ' world' }),
              chunk({}, 'stop'),
            ];
      const usage =
        'data: {"id":"chatcmpl-fixture","object":"chat.completion.chunk","choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}\n\n';
      return new Response(`${events.join('')}${usage}data: [DONE]\n\n`, {
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
      });
    }

    return new Response(
      JSON.stringify({
        id: 'chatcmpl-fixture',
        object: 'chat.completion',
        created: 1_760_000_000,
        model: 'gpt-5',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'Hello world' },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  return { fetch: fetchImpl, calls };
}
