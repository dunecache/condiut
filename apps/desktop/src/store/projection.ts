/**
 * Pure projection of event envelopes onto view state. Idempotency and ordering are decided by the
 * store (via the helpers below) before this function runs; the projection itself only describes
 * what an accepted event means for the transcript.
 */
import type { EventEnvelope } from '../api/client';
import type {
  AssistantRow,
  DesktopState,
  ErrorRow,
  PendingRequest,
  RetryContext,
  Row,
  Usage,
} from './state';

/** Frame-ms budget shared with the store's batched notification flush. */
const MAX_VISIBLE_TEXT = 200_000;

/** Remove control and bidi-override characters from untrusted event text. */
export function sanitizeText(value: string): string {
  // Control ranges are intentional here: this is the untrusted-content boundary.
  const cleaned = value.replace(
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g,
    '',
  );
  return cleaned.length > MAX_VISIBLE_TEXT ? cleaned.slice(0, MAX_VISIBLE_TEXT) : cleaned;
}

/** True when this exact envelope has already been consumed. */
export function isDuplicate(
  envelope: EventEnvelope,
  seenIds: ReadonlySet<string>,
  seenObjects: WeakSet<object>,
): boolean {
  if (envelope.id !== undefined) return seenIds.has(envelope.id);
  return seenObjects.has(envelope);
}

/** True when the envelope is older than the newest sequence already applied. */
export function isOutOfOrder(envelope: EventEnvelope, lastSequence: number): boolean {
  return envelope.sequence !== undefined && envelope.sequence < lastSequence;
}

/** Narrow an unknown payload to a string-keyed record. */
function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

/** Read a non-empty string field from an event payload. */
function textField(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Read an error message from the serialized error shape used on the wire. */
function errorMessage(payload: Record<string, unknown>): string {
  const error = asRecord(payload.error);
  return sanitizeText(textField(error, 'message') ?? textField(payload, 'message') ?? 'Request failed');
}

/** Read optional token usage from a completed event. */
function readUsage(payload: Record<string, unknown>): Usage | undefined {
  const value = payload.usage;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const usage = value as Record<string, unknown>;
  const result: Usage = {};
  for (const key of ['inputTokens', 'outputTokens', 'cachedTokens'] as const) {
    const count = usage[key];
    if (typeof count === 'number' && Number.isFinite(count)) result[key] = count;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function rowsFor(state: DesktopState, sessionId: string): Row[] {
  return state.messagesBySession[sessionId] ?? [];
}

function withRows(state: DesktopState, sessionId: string, rows: Row[]): DesktopState {
  return {
    ...state,
    messagesBySession: { ...state.messagesBySession, [sessionId]: rows },
  };
}

function appendRow(state: DesktopState, sessionId: string, row: Row): DesktopState {
  return withRows(state, sessionId, [...rowsFor(state, sessionId), row]);
}

function patchAssistant(
  state: DesktopState,
  sessionId: string,
  rowId: string | undefined,
  patch: Partial<AssistantRow>,
): { state: DesktopState; patched: boolean } {
  const rows = rowsFor(state, sessionId);
  const index = rowId === undefined ? -1 : rows.findIndex((row) => row.id === rowId);
  if (index < 0) return { state, patched: false };
  const row = rows[index];
  if (row === undefined || row.kind !== 'assistant') return { state, patched: false };
  const updated: AssistantRow = sanitizeAssistant({ ...row, ...patch });
  const nextRows = [...rows];
  nextRows[index] = updated;
  return { state: withRows(state, sessionId, nextRows), patched: true };
}

/** Keep streamed text inert even if an upstream producer skipped sanitization. */
function sanitizeAssistant(row: AssistantRow): AssistantRow {
  return { ...row, content: sanitizeText(row.content) };
}

/** Find the assistant row that belongs to a request (or the still-streaming tail). */
function findAssistantRow(state: DesktopState, sessionId: string, requestId?: string): AssistantRow | undefined {
  const rows = rowsFor(state, sessionId);
  if (requestId !== undefined) {
    const match = rows.find((row) => row.kind === 'assistant' && row.requestId === requestId);
    if (match !== undefined && match.kind === 'assistant') return match;
  }
  const tail = rows[rows.length - 1];
  return tail !== undefined && tail.kind === 'assistant' && tail.streaming ? tail : undefined;
}

function clearActive(state: DesktopState, sessionId: string): DesktopState {
  return { ...state, activeRequestIdBySession: withoutKey(state.activeRequestIdBySession, sessionId) };
}

function dropPending(state: DesktopState, requestId: string | undefined): DesktopState {
  if (requestId === undefined) return state;
  return { ...state, pendingByRequestId: withoutKey(state.pendingByRequestId, requestId) };
}

/**
 * Apply one accepted envelope. Returns the same object when the event has no view effect, which
 * keeps React from re-rendering on unrelated stream traffic.
 */
export function projectEvent(state: DesktopState, envelope: EventEnvelope): DesktopState {
  const payload = asRecord(envelope.payload);
  const sessionId = textField(payload, 'sessionId');
  if (sessionId === undefined) return state;
  const timestamp = envelope.timestamp;

  switch (envelope.type) {
    case 'chat.request.started': {
      const requestId = textField(payload, 'requestId');
      if (requestId === undefined) return state;
      const userMessageId = textField(payload, 'userMessageId');
      const pending: PendingRequest | undefined = state.pendingByRequestId[requestId];
      let next = state;
      if (userMessageId !== undefined) {
        if (pending !== undefined) {
          // Remember the persisted id so a later failure can offer a duplicate-free retry.
          next = {
            ...next,
            pendingByRequestId: {
              ...next.pendingByRequestId,
              [requestId]: { ...pending, userMessageId },
            },
          };
        }
        const alreadyPresent = rowsFor(next, sessionId).some((row) => row.id === userMessageId);
        if (!alreadyPresent) {
          next = appendRow(next, sessionId, {
            kind: 'user',
            id: userMessageId,
            sessionId,
            content: sanitizeText(pending?.prompt ?? ''),
            createdAt: timestamp,
          });
        }
      }
      next = {
        ...next,
        activeRequestIdBySession: {
          ...next.activeRequestIdBySession,
          [sessionId]: requestId,
        },
      };
      const assistantId = `assistant_${requestId}`;
      if (!rowsFor(next, sessionId).some((row) => row.id === assistantId)) {
        next = appendRow(next, sessionId, {
          kind: 'assistant',
          id: assistantId,
          sessionId,
          content: '',
          createdAt: timestamp,
          streaming: true,
          stopped: false,
          requestId,
          ...(userMessageId === undefined ? {} : { userMessageId }),
        });
      }
      return next;
    }

    case 'stream.text.delta': {
      const delta = textField(payload, 'text');
      if (delta === undefined) return state;
      const requestId = state.activeRequestIdBySession[sessionId];
      const tail = findAssistantRow(state, sessionId, requestId);
      if (tail !== undefined) {
        return patchAssistant(state, sessionId, tail.id, {
          content: tail.content + sanitizeText(delta),
        }).state;
      }
      return appendRow(state, sessionId, {
        kind: 'assistant',
        id: `assistant_${requestId ?? envelope.id ?? timestamp}`,
        sessionId,
        content: sanitizeText(delta),
        createdAt: timestamp,
        streaming: true,
        stopped: false,
        ...(requestId === undefined ? {} : { requestId }),
      });
    }

    case 'chat.request.completed': {
      const requestId = textField(payload, 'requestId') ?? state.activeRequestIdBySession[sessionId];
      const target = findAssistantRow(state, sessionId, requestId);
      let next = target === undefined ? state : patchAssistant(state, sessionId, target.id, {
        streaming: false,
        ...(textField(payload, 'messageId') === undefined
          ? {}
          : { messageId: textField(payload, 'messageId') }),
        ...(readUsage(payload) === undefined ? {} : { usage: readUsage(payload) }),
      }).state;
      next = clearActive(next, sessionId);
      return dropPending(next, requestId);
    }

    case 'chat.request.cancelled': {
      const requestId = textField(payload, 'requestId') ?? state.activeRequestIdBySession[sessionId];
      const target = findAssistantRow(state, sessionId, requestId);
      let next = state;
      if (target !== undefined) {
        const partial = textField(payload, 'partialText');
        next = patchAssistant(state, sessionId, target.id, {
          streaming: false,
          stopped: true,
          ...(target.content.length === 0 && partial !== undefined
            ? { content: sanitizeText(partial) }
            : {}),
        }).state;
      }
      next = clearActive(next, sessionId);
      return dropPending(next, requestId);
    }

    case 'chat.request.failed':
    case 'stream.error': {
      const requestId = textField(payload, 'requestId') ?? state.activeRequestIdBySession[sessionId];
      const target = findAssistantRow(state, sessionId, requestId);
      const pending = requestId === undefined ? undefined : state.pendingByRequestId[requestId];
      const retry: RetryContext | undefined =
        pending === undefined
          ? undefined
          : {
              prompt: pending.prompt,
              ...(pending.userMessageId === undefined ? {} : { userMessageId: pending.userMessageId }),
            };
      const errorRow: ErrorRow = {
        kind: 'error',
        id: `error_${requestId ?? envelope.id ?? timestamp}`,
        sessionId,
        message: errorMessage(payload),
        createdAt: timestamp,
        ...(requestId === undefined ? {} : { requestId }),
        ...(retry === undefined ? {} : { retry }),
      };
      let next = state;
      if (target !== undefined) {
        const rows = rowsFor(next, sessionId).filter((row) => row.id !== target.id);
        next = withRows(next, sessionId, [...rows, errorRow]);
      } else {
        next = appendRow(next, sessionId, errorRow);
      }
      next = clearActive(next, sessionId);
      return dropPending(next, requestId);
    }

    default:
      return state;
  }
}
