import type { AgentId, MessageId, SessionId } from '@conduit/shared';

/** Typed event map on the in-process bus (ADR-004). Extend here, not per publisher. */
export interface ConduitEventMap {
  'session.created': { sessionId: SessionId; agentId: AgentId };
  'session.resumed': { sessionId: SessionId };
  'session.closed': { sessionId: SessionId };
  'message.appended': { sessionId: SessionId; messageId: MessageId };
  'stream.delta': { sessionId: SessionId; delta: string };
}

export type EventTypeOf<M> = Extract<keyof M, string>;
export type BusEvent<M, K extends EventTypeOf<M>> = {
  type: K;
  payload: M[K];
  timestamp: string;
};

export interface SubscribeOptions {
  /** Maximum buffered items per subscriber; oldest items are dropped past this. */
  capacity?: number;
  signal?: AbortSignal;
}
