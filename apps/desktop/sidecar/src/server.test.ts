import { describe, expect, it } from 'vitest';
import { startSidecar, type SidecarHandle } from './server.js';
import type { ConduitApiLike, ConduitEventEnvelope } from './types.js';

interface FakeCore {
  api: ConduitApiLike;
  emit(envelope: ConduitEventEnvelope): void;
  cancelled: string[];
  closed: boolean;
}

function fakeCore(): FakeCore {
  const queue: ConduitEventEnvelope[] = [];
  const waiters: Array<(result: IteratorResult<ConduitEventEnvelope>) => void> = [];
  let finished = false;
  const events: AsyncIterable<ConduitEventEnvelope> = {
    [Symbol.asyncIterator]: () => ({
      next: (): Promise<IteratorResult<ConduitEventEnvelope>> => {
        const value = queue.shift();
        if (value !== undefined) return Promise.resolve({ value, done: false });
        if (finished) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => waiters.push(resolve));
      },
      return: async () => {
        finished = true;
        while (waiters.length > 0) waiters.shift()?.({ value: undefined, done: true });
        return { value: undefined, done: true };
      },
    }),
  };
  const cancelled: string[] = [];
  const core: FakeCore = {
    cancelled,
    closed: false,
    emit(envelope) {
      const waiter = waiters.shift();
      if (waiter) waiter({ value: envelope, done: false });
      else queue.push(envelope);
    },
    api: {
      services: {
        sessions: { list: async () => [{ id: 'sess_1' }] },
        chat: {
          cancel: async (requestId: string) => {
            cancelled.push(requestId);
            return true;
          },
        },
        secrets: { put: async () => ({ credentialRef: 'cred_1' }) },
      },
      events,
      close: async () => {
        core.closed = true;
      },
    },
  };
  return core;
}

async function startFake(): Promise<{ sidecar: SidecarHandle; core: FakeCore }> {
  const core = fakeCore();
  const sidecar = await startSidecar({
    dataDir: '/tmp/conduit-sidecar-test',
    createCore: async () => core.api,
  });
  return { sidecar, core };
}

describe('sidecar loopback bridge', () => {
  it('serves health, call, events and cancel over a real ephemeral port', async () => {
    const { sidecar, core } = await startFake();
    try {
      const base = `http://127.0.0.1:${sidecar.port}`;
      expect(sidecar.port).toBeGreaterThan(0);

      const health = (await (await fetch(`${base}/health`)).json()) as Record<string, unknown>;
      expect(health).toMatchObject({
        status: 'ok',
        version: '0.1.0',
        dataDir: '/tmp/conduit-sidecar-test',
      });

      const call = await fetch(`${base}/call`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'call_1', service: 'sessions', method: 'list', args: {} }),
      });
      expect(call.status).toBe(200);
      expect(await call.json()).toEqual({ id: 'call_1', ok: true, result: [{ id: 'sess_1' }] });

      const forbidden = await fetch(`${base}/call`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'call_2', service: 'tools', method: 'execute', args: {} }),
      });
      expect(await forbidden.json()).toMatchObject({ ok: false, error: { code: 'forbidden' } });

      const controller = new AbortController();
      const stream = await fetch(`${base}/events`, { signal: controller.signal });
      expect(stream.headers.get('content-type')).toContain('text/event-stream');
      expect(stream.headers.get('cache-control')).toBe('no-cache');
      const reader = stream.body?.getReader();
      expect(reader).toBeDefined();
      const pending = reader?.read();
      core.emit({
        type: 'session.created',
        payload: { sessionId: 'sess_1' },
        timestamp: '2026-01-01T00:00:00.000Z',
      });
      const chunk = await pending;
      expect(new TextDecoder().decode(chunk?.value)).toContain('"type":"session.created"');
      controller.abort();
      await reader?.cancel().catch(() => undefined);

      const cancelled = await fetch(`${base}/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ requestId: 'req_1' }),
      });
      expect(await cancelled.json()).toEqual({ ok: true });
      expect(core.cancelled).toEqual(['req_1']);
    } finally {
      await sidecar.close();
    }
    expect(core.closed).toBe(true);
  });

  it('returns validation errors for malformed bodies and 404 for unknown routes', async () => {
    const { sidecar } = await startFake();
    try {
      const base = `http://127.0.0.1:${sidecar.port}`;
      const malformed = await fetch(`${base}/call`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not json',
      });
      expect(malformed.status).toBe(400);
      expect(await malformed.json()).toMatchObject({
        ok: false,
        error: { code: 'validation' },
      });

      const missingRequestId = await fetch(`${base}/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      expect(missingRequestId.status).toBe(400);

      const unknown = await fetch(`${base}/nope`);
      expect(unknown.status).toBe(404);
    } finally {
      await sidecar.close();
      await sidecar.close(); // close is idempotent
    }
  });
});
