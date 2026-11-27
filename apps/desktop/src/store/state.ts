/**
 * Local view of the domain. These shapes intentionally mirror the wire entities without importing
 * `@conduit/core`: the desktop app only ever sees values returned by the allowlisted IPC calls.
 */
import type { CoreStatusState } from '../api/client';

export type SessionState = 'idle' | 'running' | 'closed';

/** A conversation: one session definition, many messages. */
export interface Session {
  id: string;
  agentId: string;
  label?: string;
  state: SessionState;
  createdAt: string;
  updatedAt: string;
}

export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';

/** A persisted message as returned by `sessions.history`. */
export interface Message {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type ConnectionStatus = 'active' | 'disabled' | 'deleted';

/** A named provider instance. `credentialRef` is an opaque vault id, never a secret. */
export interface ProviderConnection {
  id: string;
  name: string;
  baseUrl?: string;
  credentialRef?: string;
  modelIds: string[];
  isDefault: boolean;
  requestConfig: Record<string, unknown>;
  status: ConnectionStatus;
}

/** Provider type descriptor (`openai-compatible`, `opencode`, …). */
export interface ProviderDefinition {
  id: string;
  type: string;
  name: string;
}

/** Token accounting attached to a completed turn. */
export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
}

/** Information needed to re-send a failed turn without duplicating its user message. */
export interface RetryContext {
  prompt: string;
  userMessageId?: string;
}

/** A user-authored turn, inserted only when `chat.request.started` confirms persistence. */
export interface UserRow {
  kind: 'user';
  id: string;
  sessionId: string;
  content: string;
  createdAt: string;
}

/** An assistant turn, possibly still receiving deltas or marked as stopped. */
export interface AssistantRow {
  kind: 'assistant';
  id: string;
  sessionId: string;
  content: string;
  createdAt: string;
  streaming: boolean;
  stopped: boolean;
  requestId?: string;
  messageId?: string;
  userMessageId?: string;
  usage?: Usage;
}

/** System/tool messages from history; inert text in the MVP. */
export interface SystemRow {
  kind: 'system' | 'tool';
  id: string;
  sessionId: string;
  content: string;
  createdAt: string;
}

/** Inline, turn-scoped failure with an optional retry descriptor. */
export interface ErrorRow {
  kind: 'error';
  id: string;
  sessionId: string;
  message: string;
  createdAt: string;
  requestId?: string;
  retry?: RetryContext;
}

/** One entry in a session transcript. */
export type Row = UserRow | AssistantRow | SystemRow | ErrorRow;

/** Args cached at send time so `chat.request.started` can render the persisted user turn. */
export interface PendingRequest extends RetryContext {
  connectionId?: string;
  model?: string;
}

/** Outcome of `providers.testConnection`, keyed by connection id. */
export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

/** Everything rendered by the app; React never owns execution state. */
export interface DesktopState {
  status: CoreStatusState;
  statusMessage?: string;
  version?: string;
  dataDir?: string;
  error?: string;
  conversations: Session[];
  activeSessionId: string | null;
  messagesBySession: Record<string, Row[]>;
  activeRequestIdBySession: Record<string, string>;
  pendingByRequestId: Record<string, PendingRequest>;
  connections: ProviderConnection[];
  definitions: ProviderDefinition[];
  selectedConnectionId: string | null;
  modelId: string | null;
  testResults: Record<string, ConnectionTestResult>;
  filter: string;
  draft: string;
  settingsOpen: boolean;
  theme: 'dark' | 'light';
  sidebarOpen: boolean;
}

/** Empty state used at boot and by pure projection tests. */
export function initialState(): DesktopState {
  return {
    status: 'starting',
    conversations: [],
    activeSessionId: null,
    messagesBySession: {},
    activeRequestIdBySession: {},
    pendingByRequestId: {},
    connections: [],
    definitions: [],
    selectedConnectionId: null,
    modelId: null,
    testResults: {},
    filter: '',
    draft: '',
    settingsOpen: false,
    theme: 'dark',
    sidebarOpen: false,
  };
}

/** Mapping from a persisted message to a transcript row (never restores a streaming state). */
export function messageToRow(message: Message): Row {
  const createdAt = message.createdAt;
  switch (message.role) {
    case 'user':
      return {
        kind: 'user',
        id: message.id,
        sessionId: message.sessionId,
        content: message.content,
        createdAt,
      };
    case 'assistant':
      return {
        kind: 'assistant',
        id: message.id,
        sessionId: message.sessionId,
        content: message.content,
        createdAt,
        streaming: false,
        stopped: false,
        messageId: message.id,
      };
    default:
      return {
        kind: message.role,
        id: message.id,
        sessionId: message.sessionId,
        content: message.content,
        createdAt,
      };
  }
}
