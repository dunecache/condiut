import { ValidationError } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { createFixtureFetch } from './__fixtures__/http.js';
import { createOpenCodeAdapter } from './opencode.js';

describe('OpenCode adapter (verified Console gateway)', () => {
  it('routes through the Console base URL with a stable session header', async () => {
    const fixture = createFixtureFetch('complete');
    const adapter = createOpenCodeAdapter({
      profile: 'console',
      apiKey: 'oc_sk_fixture',
      sessionId: 'ses_fixture',
      modelIds: ['gpt-5'],
      fetch: fixture.fetch,
    });
    const result = await adapter.complete({
      model: 'gpt-5',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(result.text).toBe('Hello world');
    expect(fixture.calls[0]?.url).toContain('opencode.ai/inference');
    expect(fixture.calls[0]?.headers['x-opencode-session']).toBe('ses_fixture');
  });

  it('uses the Go base URL', async () => {
    const fixture = createFixtureFetch('complete');
    const adapter = createOpenCodeAdapter({
      profile: 'go',
      apiKey: 'oc_sk_fixture',
      modelIds: ['gpt-5'],
      fetch: fixture.fetch,
    });
    await adapter.complete({ model: 'gpt-5', messages: [{ role: 'user', content: 'hi' }] });
    expect(fixture.calls[0]?.url).toContain('/inference/go/');
  });

  it('keeps Zen behind a feature flag with no invented behavior', async () => {
    expect(() => createOpenCodeAdapter({ profile: 'zen', apiKey: 'x' })).toThrow(ValidationError);
    const flagged = createOpenCodeAdapter({ profile: 'zen', apiKey: 'x', enableZen: true });
    expect(await flagged.testConnection()).toMatchObject({ ok: false });
  });
});
