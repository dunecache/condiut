import { describe, expect, it } from 'vitest';
import { createHandler, redactSecrets, toApiError } from './handlers.js';
import type { ApiErrorCode, ConduitApiLike } from './types.js';

function apiWith(services: Record<string, Record<string, unknown>>): ConduitApiLike {
  return {
    services,
    events: (async function* () {
      /* no events in unit tests */
    })(),
    close: async () => undefined,
  };
}

describe('createHandler', () => {
  it('dispatches allowlisted calls with the args object and echoes the call id', async () => {
    const seen: unknown[] = [];
    const api = apiWith({
      sessions: {
        list: async (args: unknown) => {
          seen.push(args);
          return [{ id: 'sess_1' }];
        },
      },
    });

    const response = await createHandler(api)('sessions', 'list', { limit: 1 }, 'call_1');

    expect(seen).toEqual([{ limit: 1 }]);
    expect(response).toEqual({ id: 'call_1', ok: true, result: [{ id: 'sess_1' }] });
  });

  it('rejects non-allowlisted pairs before touching the service object', async () => {
    let called = false;
    const api = apiWith({
      tools: {
        execute: async () => {
          called = true;
        },
      },
    });

    const response = await createHandler(api)('tools', 'execute', {});

    expect(called).toBe(false);
    expect(response.ok).toBe(false);
    expect(response.error?.code).toBe('forbidden');
    expect(response.id).toMatch(/^.+/);
  });

  it('reports missing groups, missing methods, and non-function members as not_found', async () => {
    const api = apiWith({ sessions: { rename: 'not a function' } });
    const handle = createHandler(api);
    expect((await handle('providers', 'list', {})).error?.code).toBe('not_found');
    expect((await handle('sessions', 'get', {})).error?.code).toBe('not_found');
    expect((await handle('sessions', 'rename', {})).error?.code).toBe('not_found');
  });

  it.each<[unknown, ApiErrorCode]>([
    [Object.assign(new Error('no'), { code: 'not_found' }), 'not_found'],
    [Object.assign(new Error('bad input'), { code: 'validation' }), 'validation'],
    [Object.assign(new Error('denied'), { code: 'permission' }), 'forbidden'],
    [Object.assign(new Error('auth failed'), { code: 'provider_auth' }), 'provider'],
    [Object.assign(new Error('stopped'), { name: 'AbortError' }), 'cancelled'],
    [new Error('unexpected'), 'internal'],
    ['plain string failure', 'internal'],
  ])('maps thrown %j to %s', (thrown, expected) => {
    expect(toApiError(thrown).code).toBe(expected);
  });

  it('never leaks a secret value through an error message or serialized response', async () => {
    const secret = 'sk-ant-api03-superSecretValue-1234567890';
    const thrown = Object.assign(new Error(`vault rejected ${secret} and Bearer ${secret}`), {
      code: 'provider_auth',
      details: { secret },
      cause: { secret },
      stack: `stack trace with ${secret}`,
    });
    const api = apiWith({
      secrets: {
        put: async () => {
          throw thrown;
        },
      },
    });

    const response = await createHandler(api)('secrets', 'put', { secret }, 'call_secret');
    const serialized = JSON.stringify(response);

    expect(response.ok).toBe(false);
    expect(response.error?.code).toBe('provider');
    expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain('Bearer');
    expect(serialized).not.toContain('stack trace');
    expect(serialized).not.toContain('details');
  });

  it('redacts credentials in JSON without breaking its structure', () => {
    const raw = JSON.stringify({
      type: 'provider.testConnection',
      payload: { authorization: 'Bearer abc123', apiKey: 'sk-proj-secret-value-1234' },
    });

    const redacted = redactSecrets(raw);

    expect(() => JSON.parse(redacted)).not.toThrow();
    expect(redacted).not.toContain('abc123');
    expect(redacted).not.toContain('sk-proj-secret-value-1234');
  });

  it('scrubs secrets supplied under a benign key when the error echoes them', async () => {
    const secret = 'super-secret-value-xyz';
    const api = apiWith({
      secrets: {
        // The bridge translates the named-args object into the core's positional string.
        put: async (value: unknown) => {
          throw new Error(`cannot store ${String(value)}`);
        },
      },
    });

    const response = await createHandler(api)('secrets', 'put', { credential: secret });

    expect(JSON.stringify(response)).not.toContain(secret);
    expect(response.error?.message).toContain('[redacted]');
  });
});
