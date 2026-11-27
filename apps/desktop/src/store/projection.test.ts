import { describe, expect, it } from 'vitest';
import type { EventEnvelope } from '../api/client';
import { isDuplicate, isOutOfOrder, projectEvent, sanitizeText } from './projection';
import { initialState, type DesktopState, type ErrorRow } from './state';

function envelope(
  type: string,
  payload: Record<string, unknown>,
  sequence: number,
  id?: string,
): EventEnvelope {
  return {
    ...(id === undefined ? {} : { id }),
    sequence,
    type,
    payload,
    timestamp: '2026-01-01T00:00:00.000Z',
  };
}

function rowsFor(state: DesktopState, sessionId = 'sess_1') {
  return state.messagesBySession[sessionId] ?? [];
}

const started = (id = 'evt_start'): EventEnvelope =>
  envelope(
    'chat.request.started',
    { sessionId: 'sess_1', requestId: 'req_1', userMessageId: 'msg_u1' },
    1,
    id,
  );

function withPending(): DesktopState {
  return {
    ...initialState(),
    activeSessionId: 'sess_1',
    pendingByRequestId: { req_1: { prompt: 'hello there' } },
  };
}

describe('event gating', () => {
  it('deduplicates by stable id and falls back to object identity', () => {
    const ids = new Set<string>();
    const objects = new WeakSet<object>();
    const first = envelope('stream.text.delta', { sessionId: 'sess_1', text: 'a' }, 1, 'evt_1');
    expect(isDuplicate(first, ids, objects)).toBe(false);
    ids.add('evt_1');
    expect(isDuplicate(first, ids, objects)).toBe(true);

    const anonymous = envelope('stream.text.delta', { sessionId: 'sess_1', text: 'b' }, 2);
    expect(isDuplicate(anonymous, ids, objects)).toBe(false);
    objects.add(anonymous);
    expect(isDuplicate(anonymous, ids, objects)).toBe(true);
  });

  it('drops out-of-order sequences but keeps frames without a sequence', () => {
    expect(isOutOfOrder(envelope('x', {}, 2), 5)).toBe(true);
    expect(isOutOfOrder(envelope('x', {}, 6), 5)).toBe(false);
    expect(
      isOutOfOrder(
        { type: 'x', payload: {}, timestamp: '2026-01-01T00:00:00.000Z' },
        9,
      ),
    ).toBe(false);
  });
});

describe('projectEvent', () => {
  it('appends deltas to the trailing assistant row and finalises on completion', () => {
    let state = projectEvent(withPending(), started());
    expect(rowsFor(state).map((row) => row.kind)).toEqual(['user', 'assistant']);
    const user = rowsFor(state)[0];
    expect(user?.kind === 'user' && user.content).toBe('hello there');
    expect(state.activeRequestIdBySession['sess_1']).toBe('req_1');

    state = projectEvent(
      state,
      envelope('stream.text.delta', { sessionId: 'sess_1', text: 'Hello ' }, 2, 'evt_d1'),
    );
    state = projectEvent(
      state,
      envelope('stream.text.delta', { sessionId: 'sess_1', text: 'world' }, 3, 'evt_d2'),
    );
    const streaming = rowsFor(state)[1];
    expect(streaming?.kind === 'assistant' && streaming.content).toBe('Hello world');
    expect(streaming?.kind === 'assistant' && streaming.streaming).toBe(true);

    state = projectEvent(
      state,
      envelope(
        'chat.request.completed',
        {
          sessionId: 'sess_1',
          requestId: 'req_1',
          messageId: 'msg_a1',
          usage: { inputTokens: 12, outputTokens: 4 },
        },
        4,
        'evt_done',
      ),
    );
    const done = rowsFor(state)[1];
    expect(done?.kind === 'assistant' && done.streaming).toBe(false);
    expect(done?.kind === 'assistant' && done.messageId).toBe('msg_a1');
    expect(done?.kind === 'assistant' && done.usage?.inputTokens).toBe(12);
    expect(state.activeRequestIdBySession['sess_1']).toBeUndefined();
    expect(state.pendingByRequestId['req_1']).toBeUndefined();
  });

  it('keeps partial text and marks the row stopped on cancellation', () => {
    const base = projectEvent(
      withPending(),
      envelope('stream.text.delta', { sessionId: 'sess_1', text: 'partial' }, 1, 'evt_d'),
    );
    const state = projectEvent(
      base,
      envelope(
        'chat.request.cancelled',
        { sessionId: 'sess_1', requestId: 'req_1', partialText: 'other' },
        2,
        'evt_cancel',
      ),
    );
    const row = rowsFor(state)[0];
    expect(row?.kind === 'assistant' && row.content).toBe('partial');
    expect(row?.kind === 'assistant' && row.stopped).toBe(true);
    expect(row?.kind === 'assistant' && row.streaming).toBe(false);
    expect(state.activeRequestIdBySession['sess_1']).toBeUndefined();
  });

  it('replaces the assistant row with a retryable error on failure', () => {
    const base = projectEvent(withPending(), started());
    const state = projectEvent(
      base,
      envelope(
        'chat.request.failed',
        { sessionId: 'sess_1', requestId: 'req_1', error: { message: 'provider offline' } },
        2,
        'evt_fail',
      ),
    );
    expect(rowsFor(state).map((row) => row.kind)).toEqual(['user', 'error']);
    const error = rowsFor(state)[1];
    expect(error?.kind === 'error' && error.message).toBe('provider offline');
    expect(error?.kind === 'error' && error.retry).toEqual({
      prompt: 'hello there',
      userMessageId: 'msg_u1',
    });
    expect(state.activeRequestIdBySession['sess_1']).toBeUndefined();
  });

  it('records stream errors as inline rows without a retry when no request is active', () => {
    const state = projectEvent(
      initialState(),
      envelope(
        'stream.error',
        { sessionId: 'sess_1', error: { message: 'stream broke' } },
        1,
        'evt_stream_error',
      ),
    );
    expect(rowsFor(state)).toHaveLength(1);
    const error = rowsFor(state)[0];
    expect(error?.kind === 'error' && error.message).toBe('stream broke');
    expect(error?.kind === 'error' && error.retry).toBeUndefined();
  });

  it('keeps distinct provider failure messages distinct across turns (AC-11)', () => {
    let state = projectEvent(withPending(), started());
    state = projectEvent(
      state,
      envelope(
        'chat.request.failed',
        {
          sessionId: 'sess_1',
          requestId: 'req_1',
          error: { message: 'invalid_api_key: credential rejected' },
        },
        2,
        'evt_fail_1',
      ),
    );
    state = projectEvent(
      state,
      envelope(
        'chat.request.started',
        { sessionId: 'sess_1', requestId: 'req_2', userMessageId: 'msg_u2' },
        3,
        'evt_start_2',
      ),
    );
    state = projectEvent(
      state,
      envelope(
        'chat.request.failed',
        {
          sessionId: 'sess_1',
          requestId: 'req_2',
          error: { message: 'rate_limited: try again later' },
        },
        4,
        'evt_fail_2',
      ),
    );

    const messages = rowsFor(state)
      .filter((row): row is ErrorRow => row.kind === 'error')
      .map((row) => row.message);
    expect(messages).toEqual([
      'invalid_api_key: credential rejected',
      'rate_limited: try again later',
    ]);
  });

  it('strips control characters from untrusted text', () => {
    expect(sanitizeText('a\u0000b\u202Ec\nd')).toBe('abc\nd');
  });
});
