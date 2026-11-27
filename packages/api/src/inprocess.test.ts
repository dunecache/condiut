import { describe, expect, it } from 'vitest';
import { conduitEventEnvelopeSchema, createStubCore } from './contracts/index.js';
import { createInProcessApi } from './inprocess.js';

describe('in-process API contract', () => {
  it('exposes a callable service group for every client surface', async () => {
    const stub = createStubCore();
    const api = createInProcessApi(stub);
    const groups = Object.keys(api.services);
    expect(groups.sort()).toEqual(
      [
        'agents',
        'sessions',
        'messages',
        'tasks',
        'runs',
        'teams',
        'providers',
        'models',
        'tools',
        'skills',
        'workspaces',
        'approvals',
        'usage',
        'projects',
        'artifacts',
        'definitions',
        'mcp',
        'chat',
        'secrets',
      ].sort(),
    );
    for (const group of Object.values(api.services)) {
      if (typeof (group as { list?: unknown }).list === 'function') {
        expect(await (group as { list: () => Promise<unknown[]> }).list()).toEqual([]);
      }
    }
  });

  it('round-trips the event envelope schema', () => {
    const envelope = {
      type: 'session.created',
      payload: { sessionId: 'sess_1' },
      timestamp: '2026-01-01T00:00:00.000Z',
    };
    expect(conduitEventEnvelopeSchema.parse(envelope)).toEqual(envelope);
    expect(conduitEventEnvelopeSchema.safeParse({ ...envelope, timestamp: 'bad' }).success).toBe(
      false,
    );
  });

  it('streams emitted events to a client', async () => {
    const stub = createStubCore();
    const api = createInProcessApi(stub);
    const envelope = {
      type: 'session.resumed',
      payload: { sessionId: 'sess_1' },
      timestamp: '2026-01-01T00:00:00.000Z',
    };
    const received = (async () => {
      for await (const event of api.events) {
        return event;
      }
      return undefined;
    })();
    await Promise.resolve();
    stub.events.emit(envelope);
    expect(await received).toEqual(envelope);
    await api.close();
    stub.events.close();
  });
});
