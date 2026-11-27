import type {
  AgentId,
  ExecutionState,
  MessageId,
  SessionId,
  SerializedError,
} from '@conduit/shared';
import type { AdapterToolCall, AdapterUsage } from '../llm/adapter.js';

/** Typed event map on the in-process bus (ADR-004). Extend here, not per publisher. */
export interface ConduitEventMap {
  'session.created': { sessionId: SessionId; agentId: AgentId };
  'session.resumed': { sessionId: SessionId };
  'session.closed': { sessionId: SessionId };
  'message.appended': { sessionId: SessionId; messageId: MessageId };
  'stream.delta': { sessionId: SessionId; delta: string };
  'stream.text.delta': { sessionId: SessionId; text: string };
  'stream.toolcall.delta': { sessionId: SessionId; id: string; argumentsDelta: string };
  'stream.toolcall.end': { sessionId: SessionId; toolCall: AdapterToolCall };
  'stream.usage': { sessionId: SessionId; usage: AdapterUsage };
  'stream.error': { sessionId: SessionId; error: SerializedError };
  'run.state.changed': { runId: string; sessionId: string; state: ExecutionState };
  'tool.call.started': { runId: string; tool: string };
  'tool.call.completed': { runId: string; tool: string; ok: boolean };
  'tool.call.failed': { runId: string; tool: string; error: SerializedError };
  'permission.request.raised': { requestId: string; sessionId: string; tool: string };
  'permission.request.resolved': { requestId: string; decision: 'approved' | 'denied' };
  'child.spawned': { parentSessionId: string; childSessionId: string; depth: number };
  'child.completed': { childSessionId: string; result: string };
  'child.failed': { childSessionId: string; error: SerializedError };
  'task.state.changed': { taskId: string; state: string };
  'task.message.posted': {
    taskId: string;
    fromAgentId: string;
    toAgentId: string;
    message: string;
  };
  'mcp.status.changed': { server: string; status: 'stopped' | 'starting' | 'running' | 'failed' };
  /** Plain-chat lifecycle (M9). Correlates a client-minted request id with a session. */
  'chat.request.started': { sessionId: string; requestId: string; userMessageId: string };
  'chat.request.completed': {
    sessionId: string;
    requestId: string;
    messageId?: string;
    usage?: AdapterUsage;
  };
  'chat.request.cancelled': { sessionId: string; requestId: string; partialText?: string };
  'chat.request.failed': { sessionId: string; requestId: string; error: SerializedError };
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
