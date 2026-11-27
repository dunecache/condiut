// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ApiClient,
  CallResult,
  ConduitStatus,
  EventEnvelope,
  StatusNotification,
} from './api/client';
import { App } from './App';
import type { Message, Session } from './store/state';
import { DesktopStore } from './store/store';

const now = '2026-01-01T00:00:00.000Z';

const session: Session = {
  id: 'sess_1',
  agentId: 'agent_desktop',
  label: 'Existing chat',
  state: 'idle',
  createdAt: now,
  updatedAt: now,
};

interface RecordedCall {
  service: string;
  method: string;
  args: Record<string, unknown>;
}

/** Minimal scriptable IPC double: no Tauri runtime, no network, no timers beyond the store's. */
class FakeApi implements ApiClient {
  readonly calls: RecordedCall[] = [];
  readonly cancels: string[] = [];
  readonly listeners = new Set<(envelope: EventEnvelope) => void>();
  sessions: Session[] = [];
  history: Message[] = [];
  private created = 0;

  async status(): Promise<ConduitStatus> {
    return { state: 'ready', version: 'test' };
  }

  async call<T>(
    service: string,
    method: string,
    args: Record<string, unknown> = {},
  ): Promise<CallResult<T>> {
    this.calls.push({ service, method, args });
    function ok<V>(value: V): CallResult<T> {
      return { ok: true, value: value as unknown as T };
    }
    if (service === 'sessions' && method === 'list') return ok(this.sessions);
    if (service === 'sessions' && method === 'create') {
      this.created += 1;
      return ok<Session>({
        id: `sess_new_${this.created}`,
        agentId: 'agent_desktop',
        label: 'New chat',
        state: 'idle',
        createdAt: now,
        updatedAt: now,
      });
    }
    if (service === 'sessions' && method === 'history') return ok(this.history);
    if (service === 'providers' || service === 'definitions') return ok([]);
    if (service === 'chat') return ok({ text: '', messageId: 'msg_stub' });
    return ok(undefined);
  }

  async cancel(requestId: string): Promise<boolean> {
    this.cancels.push(requestId);
    return true;
  }

  async onEvent(listener: (envelope: EventEnvelope) => void): Promise<() => void> {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async onStatus(_listener: (status: StatusNotification) => void): Promise<() => void> {
    return () => undefined;
  }

  emit(type: string, payload: Record<string, unknown>, sequence: number, id: string): void {
    const envelope: EventEnvelope = { type, payload, sequence, id, timestamp: now };
    for (const listener of this.listeners) listener(envelope);
  }
}

async function renderApp(
  options: { sessions?: Session[]; history?: Message[] } = {},
): Promise<{ store: DesktopStore; api: FakeApi; unmount: () => void }> {
  const api = new FakeApi();
  api.sessions = options.sessions ?? [];
  api.history = options.history ?? [];
  const store = new DesktopStore();
  await store.attach(api);
  await store.boot();
  const view = render(<App store={store} />);
  return { store, api, unmount: view.unmount };
}

afterEach(() => {
  cleanup();
});

describe('App acceptance flows', () => {
  it('renders the empty-state heading and actions for a zero-conversation store (AC-01)', async () => {
    const { unmount } = await renderApp();

    expect(screen.getByRole('heading', { name: 'Start a conversation' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Configure a model' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('log', { name: 'Conversation transcript' })).toBeNull();

    unmount();
  });

  it('copies the exact last assistant message with Ctrl+Shift+C (AC-07)', async () => {
    const writeText = vi.fn(async (_text: string): Promise<void> => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const content = 'Hello **exact** world';
    const history: Message[] = [
      {
        id: 'msg_a1',
        sessionId: session.id,
        role: 'assistant',
        content,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const { store, unmount } = await renderApp({ sessions: [session], history });

    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'C',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
      }),
    );

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(content);
    expect(store.getSnapshot().messagesBySession[session.id]?.[0]?.kind).toBe('assistant');
    unmount();
  });

  it('completes new chat → send → stop → retry → settings → back using only the keyboard (AC-15)', async () => {
    const user = userEvent.setup();
    const { api, unmount } = await renderApp();

    // New chat: Ctrl+N reaches `sessions.create` and enables the composer.
    await user.keyboard('{Control>}n{/Control}');
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'create' && call.service === 'sessions')).toBe(
        true,
      ),
    );
    await waitFor(() =>
      expect(
        (screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement).disabled,
      ).toBe(false),
    );

    // Send: populate the composer, then press Enter through user-event. A single change avoids
    // racing the store's batched snapshots with fast per-character typing.
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    await user.click(input);
    fireEvent.change(input, { target: { value: 'keyboard prompt' } });
    await waitFor(() => expect(input.value).toBe('keyboard prompt'));
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        api.calls.some(
          (call) =>
            call.service === 'chat' &&
            call.method === 'send' &&
            call.args['prompt'] === 'keyboard prompt',
        ),
      ).toBe(true),
    );
    const sent = api.calls.find((call) => call.service === 'chat' && call.method === 'send');
    const sessionId = String(sent?.args['sessionId'] ?? '');
    const requestId = String(sent?.args['requestId'] ?? '');

    // Stop: a started event marks the turn streaming; Escape cancels that request id.
    api.emit(
      'chat.request.started',
      { sessionId, requestId, userMessageId: 'msg_u1' },
      1,
      'kb_start',
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Stop generation' })).toBeTruthy(),
    );
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(api.cancels).toContain(requestId));

    // Retry: a failed turn exposes a keyboard-focusable Retry control; Enter resends it.
    api.emit(
      'chat.request.failed',
      { sessionId, requestId, error: { message: 'fixture failure' } },
      2,
      'kb_fail',
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy());
    screen.getByRole('button', { name: 'Retry' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(api.calls.filter((call) => call.service === 'chat' && call.method === 'send')).toHaveLength(
        2,
      ),
    );
    const retry = api.calls.filter((call) => call.service === 'chat' && call.method === 'send')[1];
    expect(retry?.args['userMessageId']).toBe('msg_u1');

    // Settings then back: Ctrl+, opens settings and Escape returns to chat.
    await user.keyboard('{Control>},{/Control}');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Settings' })).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Message' })).toBeTruthy();

    unmount();
  });
});
