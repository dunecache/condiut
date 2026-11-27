import { describe, expect, it } from 'vitest';
import type {
  ApiErrorInfo,
  CallResult,
  ConduitStatus,
  EventEnvelope,
  FakeApiClient,
  StatusNotification,
} from '../api/client';
import { DesktopStore } from './store';
import type { Message, ProviderConnection, ProviderDefinition, Session } from './state';

type Handler = (args: Record<string, unknown>) => CallResult<unknown>;

function ok(value: unknown): CallResult<unknown> {
  return { ok: true, value };
}

function fail(message: string, code = 'internal'): CallResult<unknown> {
  const error: ApiErrorInfo = { name: 'TestError', code, message };
  return { ok: false, error };
}

const now = '2026-01-01T00:00:00.000Z';

const session: Session = { id: 'sess_1', agentId: 'agent_desktop', label: 'First', state: 'idle', createdAt: now, updatedAt: now };
const connection: ProviderConnection = {
  id: 'conn_1',
  name: 'Local',
  modelIds: ['gpt-4o-mini'],
  isDefault: true,
  requestConfig: {},
  status: 'active',
};
const definition: ProviderDefinition = { id: 'prov_1', type: 'openai-compatible', name: 'OpenAI-compatible' };
const history: Message[] = [
  { id: 'msg_1', sessionId: 'sess_1', role: 'user', content: 'older', createdAt: now, updatedAt: now },
];

/** Scriptable IPC double used by every store test. */
class Fake implements FakeApiClient {
  readonly handlers = new Map<string, Handler>();
  readonly calls: Array<{ service: string; method: string; args: Record<string, unknown> }> = [];
  readonly cancels: string[] = [];
  readonly events = new Set<(envelope: EventEnvelope) => void>();
  readonly statuses = new Set<(status: StatusNotification) => void>();
  coreStatus: ConduitStatus = { state: 'ready', version: 'test' };

  onCall(key: string, handler: Handler): void {
    this.handlers.set(key, handler);
  }

  async status(): Promise<ConduitStatus> {
    return this.coreStatus;
  }

  async call<T>(service: string, method: string, args: Record<string, unknown> = {}): Promise<CallResult<T>> {
    this.calls.push({ service, method, args });
    const handler = this.handlers.get(`${service}.${method}`);
    if (handler === undefined) {
      return fail(`no handler for ${service}.${method}`, 'not_found') as unknown as CallResult<T>;
    }
    return handler(args) as unknown as CallResult<T>;
  }

  async cancel(requestId: string): Promise<boolean> {
    this.cancels.push(requestId);
    return true;
  }

  async onEvent(listener: (envelope: EventEnvelope) => void): Promise<() => void> {
    this.events.add(listener);
    return () => this.events.delete(listener);
  }

  async onStatus(listener: (status: StatusNotification) => void): Promise<() => void> {
    this.statuses.add(listener);
    return () => this.statuses.delete(listener);
  }

  emit(envelope: EventEnvelope): void {
    for (const listener of this.events) listener(envelope);
  }

  emitEvent(envelope: EventEnvelope): void {
    this.emit(envelope);
  }

  emitStatus(status: StatusNotification): void {
    for (const listener of this.statuses) listener(status);
  }
}

function defaultFake(): Fake {
  const fake = new Fake();
  fake.onCall('sessions.list', () => ok([session]));
  fake.onCall('sessions.history', () => ok(history));
  fake.onCall('providers.list', () => ok([connection]));
  fake.onCall('definitions.list', () => ok([definition]));
  fake.onCall('chat.send', () => ok({ text: '' }));
  return fake;
}

async function booted(fake: Fake): Promise<DesktopStore> {
  const store = new DesktopStore();
  await store.attach(fake);
  await store.boot();
  return store;
}

function event(type: string, payload: Record<string, unknown>, sequence: number, id: string): EventEnvelope {
  return { id, sequence, type, payload, timestamp: now };
}

describe('DesktopStore', () => {
  it('boots by loading conversations, connections, definitions and history', async () => {
    const fake = defaultFake();
    const store = await booted(fake);
    const state = store.getSnapshot();
    expect(state.status).toBe('ready');
    expect(state.activeSessionId).toBe('sess_1');
    expect(state.conversations).toEqual([session]);
    expect(state.connections).toEqual([connection]);
    expect(state.definitions).toEqual([definition]);
    expect(state.selectedConnectionId).toBe('conn_1');
    expect(state.modelId).toBe('gpt-4o-mini');
    expect((state.messagesBySession['sess_1'] ?? []).map((row) => row.kind)).toEqual(['user']);
    expect(fake.calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ service: 'sessions', method: 'history', args: { id: 'sess_1' } }),
      ]),
    );
  });

  it('sends with a minted request id and projects the event stream', async () => {
    const fake = defaultFake();
    const store = await booted(fake);
    store.setDraft('hello there');
    await store.send('  hello there  ');

    const send = fake.calls.find((call) => call.method === 'send');
    expect(send?.service).toBe('chat');
    const requestId = String(send?.args['requestId'] ?? '');
    expect(requestId).toMatch(/^req_/);
    expect(send?.args).toMatchObject({
      sessionId: 'sess_1',
      prompt: 'hello there',
      connectionId: 'conn_1',
      model: 'gpt-4o-mini',
    });
    expect(store.getSnapshot().draft).toBe('');

    fake.emit(
      event('chat.request.started', { sessionId: 'sess_1', requestId, userMessageId: 'msg_u2' }, 1, 'e1'),
    );
    fake.emit(event('stream.text.delta', { sessionId: 'sess_1', text: 'Hi ' }, 2, 'e2'));
    fake.emit(event('stream.text.delta', { sessionId: 'sess_1', text: 'there' }, 3, 'e3'));
    fake.emit(
      event('chat.request.completed', { sessionId: 'sess_1', requestId, messageId: 'msg_a2' }, 4, 'e4'),
    );

    const rows = store.getSnapshot().messagesBySession['sess_1'] ?? [];
    expect(rows.map((row) => row.kind)).toEqual(['user', 'user', 'assistant']);
    const assistant = rows[2];
    expect(assistant?.kind === 'assistant' && assistant.content).toBe('Hi there');
    expect(assistant?.kind === 'assistant' && assistant.streaming).toBe(false);
  });

  it('cancels the active request by request id', async () => {
    const fake = defaultFake();
    const store = await booted(fake);
    await store.send('stop me');
    const requestId = String(
      fake.calls.find((call) => call.method === 'send')?.args['requestId'] ?? '',
    );
    fake.emit(
      event('chat.request.started', { sessionId: 'sess_1', requestId, userMessageId: 'msg_u3' }, 1, 'e1'),
    );
    await store.stop();
    expect(fake.cancels).toEqual([requestId]);
  });

  it('retries a failed turn with the original user message id and a fresh request id', async () => {
    const fake = defaultFake();
    const store = await booted(fake);
    await store.send('retry me');
    const first = fake.calls.find((call) => call.method === 'send');
    const firstId = String(first?.args['requestId'] ?? '');
    fake.emit(
      event('chat.request.started', { sessionId: 'sess_1', requestId: firstId, userMessageId: 'msg_u4' }, 1, 'e1'),
    );
    fake.emit(
      event(
        'chat.request.failed',
        { sessionId: 'sess_1', requestId: firstId, error: { message: 'offline' } },
        2,
        'e2',
      ),
    );
    expect((store.getSnapshot().messagesBySession['sess_1'] ?? []).some((row) => row.kind === 'error')).toBe(true);

    await store.retry();
    const sends = fake.calls.filter((call) => call.method === 'send');
    expect(sends).toHaveLength(2);
    expect(sends[1]?.args['userMessageId']).toBe('msg_u4');
    expect(sends[1]?.args['requestId']).not.toBe(firstId);
    expect((store.getSnapshot().messagesBySession['sess_1'] ?? []).some((row) => row.kind === 'error')).toBe(false);
  });

  it('writes API keys to secrets.put and keeps only the credential reference', async () => {
    const fake = new Fake();
    fake.onCall('sessions.list', () => ok([]));
    fake.onCall('providers.list', () => ok([]));
    fake.onCall('definitions.list', () => ok([]));
    fake.onCall('definitions.create', () => ok(definition));
    let secretSeen = '';
    fake.onCall('secrets.put', (args) => {
      secretSeen = String(args['secret'] ?? '');
      return ok({ credentialRef: 'cred_1' });
    });
    let createArgs: Record<string, unknown> = {};
    fake.onCall('providers.create', (args) => {
      createArgs = args;
      return ok(connection);
    });
    const store = await booted(fake);

    await store.createConnection({
      name: 'Local',
      apiKey: 'sk-super-secret',
      modelIds: ['gpt-4o-mini'],
      isDefault: true,
    });

    expect(secretSeen).toBe('sk-super-secret');
    expect(createArgs['credentialRef']).toBe('cred_1');
    expect(JSON.stringify(createArgs)).not.toContain('sk-super-secret');
    expect(JSON.stringify(store.getSnapshot())).not.toContain('sk-super-secret');
    expect(store.getSnapshot().connections).toEqual([connection]);
  });

  it('supports conversation actions and UI state without optimistic inserts', async () => {
    const fake = defaultFake();
    fake.onCall('sessions.create', () => ok({ ...session, id: 'sess_2', label: 'New chat' }));
    fake.onCall('sessions.rename', () => ok({ ...session, label: 'Renamed' }));
    fake.onCall('sessions.remove', () => ok(true));
    const store = await booted(fake);

    await store.newConversation();
    expect(store.getSnapshot().activeSessionId).toBe('sess_2');
    expect(store.getSnapshot().conversations).toHaveLength(2);
    expect(store.getSnapshot().messagesBySession['sess_2']).toEqual([]);

    await store.rename('sess_2', 'Renamed');
    expect(store.getSnapshot().conversations[0]?.label).toBe('Renamed');

    store.setFilter('first');
    store.setTheme('light');
    store.openSettings();
    expect(store.getSnapshot()).toMatchObject({ filter: 'first', theme: 'light', settingsOpen: true });
    store.closeSettings();

    await store.remove('sess_2');
    expect(store.getSnapshot().conversations.map((item) => item.id)).toEqual(['sess_1']);
    expect(store.getSnapshot().activeSessionId).toBe('sess_1');
  });

  it('batches subscriber notifications into one flush', async () => {
    const fake = defaultFake();
    const store = await booted(fake);
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    let notifications = 0;
    const unsubscribe = store.subscribe(() => {
      notifications += 1;
    });
    for (let index = 0; index < 5; index += 1) {
      store.consume(
        event('stream.text.delta', { sessionId: 'sess_1', text: 'x' }, index + 1, `batch_${index}`),
      );
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 60));
    expect(notifications).toBe(1);
    unsubscribe();
  });
});
