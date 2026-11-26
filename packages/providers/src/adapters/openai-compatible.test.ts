import { describe, expect, it } from 'vitest';
import { createFixtureFetch } from './__fixtures__/http.js';
import { createOpenAICompatibleAdapter, mapProviderError } from './openai-compatible.js';

const input = { model: 'gpt-5', messages: [{ role: 'user' as const, content: 'hi' }] };

describe('OpenAI-compatible adapter (AI SDK)', () => {
  it('completes a prompt from a fixture with no network', async () => {
    const fixture = createFixtureFetch('complete');
    const adapter = createOpenAICompatibleAdapter({
      name: 'fixture',
      baseUrl: 'https://fixture.local/v1',
      apiKey: 'test',
      fetch: fixture.fetch,
    });
    const result = await adapter.complete(input);
    expect(result.text).toBe('Hello world');
    expect(result.usage).toEqual({ inputTokens: 5, outputTokens: 2, cachedTokens: 0 });
    expect(fixture.calls).toHaveLength(1);
  });

  it('streams tokens and usage as adapter events', async () => {
    const fixture = createFixtureFetch('stream');
    const adapter = createOpenAICompatibleAdapter({
      name: 'fixture',
      baseUrl: 'https://fixture.local/v1',
      apiKey: 'test',
      fetch: fixture.fetch,
    });
    const events = [];
    for await (const event of adapter.stream(input)) events.push(event);
    const text = events
      .filter((e) => e.type === 'text.delta')
      .map((e) => (e.type === 'text.delta' ? e.text : ''))
      .join('');
    expect(text).toBe('Hello world');
    expect(events.some((e) => e.type === 'usage')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
  });

  it('maps auth and rate-limit failures to the M1 error taxonomy', () => {
    expect(mapProviderError({ statusCode: 401, message: 'bad key' }).code).toBe('provider_auth');
    expect(mapProviderError({ statusCode: 429, message: 'slow' }).code).toBe('provider_rate_limit');
    expect(mapProviderError(new Error('socket hang up')).code).toBe('provider_network');
  });

  it('reports actionable connection errors', async () => {
    const fixture = createFixtureFetch('auth-error');
    const adapter = createOpenAICompatibleAdapter({
      name: 'fixture',
      baseUrl: 'https://fixture.local/v1',
      apiKey: 'bad',
      modelIds: ['gpt-5'],
      fetch: fixture.fetch,
    });
    const result = await adapter.testConnection();
    expect(result.ok).toBe(false);
    expect(result.message).toContain('credential');
  });
});
