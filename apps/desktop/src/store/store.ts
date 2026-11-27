/**
 * External store for the desktop client. All execution state lives here, outside React; components
 * read immutable snapshots with `useSyncExternalStore` and call these actions for every write.
 */
import type { ApiClient, EventEnvelope, StatusNotification } from '../api/client';
import { isDuplicate, isOutOfOrder, projectEvent } from './projection';
import {
  initialState,
  messageToRow,
  type DesktopState,
  type Message,
  type PendingRequest,
  type ProviderConnection,
  type ProviderDefinition,
  type Session,
} from './state';

/** Notifications are coalesced and capped at roughly 30 fps. */
const FRAME_MS = 33;

/**
 * The chat MVP has no agent surface. Sessions still need an agent id for the persistence layer;
 * core D2 owns the corresponding placeholder agent record.
 */
const DESKTOP_AGENT_ID = 'agent_desktop';

/** Input collected by the Settings screen. The raw API key never enters the store. */
export interface NewConnectionInput {
  name: string;
  baseUrl?: string;
  apiKey?: string;
  modelIds: string[];
  isDefault: boolean;
}

/** UUID with a deterministic-enough fallback for test environments without `crypto.randomUUID`. */
function mintUuid(): string {
  const randomUUID = globalThis.crypto?.randomUUID?.();
  if (randomUUID !== undefined) return randomUUID;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    const digit = char === 'x' ? value : (value & 0x3) | 0x8;
    return digit.toString(16);
  });
}

/** The event id used to drive a locally-detected RPC failure through the normal projection path. */
function failureEnvelope(
  sessionId: string,
  requestId: string,
  message: string,
): EventEnvelope {
  return {
    type: 'chat.request.failed',
    payload: { sessionId, requestId, error: { message } },
    timestamp: new Date().toISOString(),
  };
}

export class DesktopStore {
  private state: DesktopState = initialState();
  private readonly listeners = new Set<() => void>();
  private readonly seenIds = new Set<string>();
  private readonly seenObjects = new WeakSet<object>();
  private lastSequence = 0;
  private flushScheduled = false;
  private lastFlushAt = 0;
  private api?: ApiClient;
  private detach?: () => void;

  /** Stable reference required by `useSyncExternalStore`. */
  getSnapshot = (): DesktopState => this.state;

  /** Subscribe to batched snapshot changes. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Attach IPC listeners; their unlisten functions are retained for cleanup. */
  async attach(api: ApiClient): Promise<void> {
    this.detach?.();
    this.api = api;
    try {
      const [offEvent, offStatus] = await Promise.all([
        api.onEvent((envelope) => this.consume(envelope)),
        api.onStatus((status) => this.onStatus(status)),
      ]);
      this.detach = () => {
        offEvent();
        offStatus();
      };
    } catch (error) {
      this.patch({
        error: error instanceof Error ? error.message : 'Could not subscribe to the core.',
      });
    }
  }

  /** Release listeners when the webview unmounts. */
  dispose(): void {
    this.detach?.();
    this.detach = undefined;
  }

  /** Accept one envelope: dedupe by id, drop stale sequences, then project and schedule a flush. */
  consume(envelope: EventEnvelope): void {
    if (isDuplicate(envelope, this.seenIds, this.seenObjects)) return;
    if (isOutOfOrder(envelope, this.lastSequence)) return;
    if (envelope.id !== undefined) this.seenIds.add(envelope.id);
    else this.seenObjects.add(envelope);
    if (envelope.sequence !== undefined) {
      this.lastSequence = Math.max(this.lastSequence, envelope.sequence);
    }
    const next = projectEvent(this.state, envelope);
    if (next === this.state) return;
    this.state = next;
    this.scheduleFlush();
  }

  /** Read core status and load conversations, connections and definitions. */
  async boot(): Promise<void> {
    if (this.api === undefined) {
      this.patch({ error: 'Core is not connected.', status: 'error' });
      return;
    }
    const status = await this.api.status().catch(() => undefined);
    this.patch({
      ...(status === undefined ? {} : { version: status.version }),
      ...(status?.dataDir === undefined ? {} : { dataDir: status.dataDir }),
      ...(status === undefined
        ? {}
        : { status: status.state, ...(status.state === 'error' ? { error: 'Core failed to start.' } : {}) }),
    });

    const [sessions, connections, definitions] = await Promise.all([
      this.call<Session[]>('sessions', 'list'),
      this.call<ProviderConnection[]>('providers', 'list'),
      this.call<ProviderDefinition[]>('definitions', 'list'),
    ]);
    const availableConnections = connections ?? [];
    const preferred =
      availableConnections.find((connection) => connection.isDefault) ?? availableConnections[0];
    const modelId = preferred?.modelIds[0];
    this.patch({
      conversations: sessions ?? [],
      connections: availableConnections,
      definitions: definitions ?? [],
      selectedConnectionId: preferred?.id ?? null,
      ...(modelId === undefined ? { modelId: null } : { modelId }),
    });

    const active = this.state.activeSessionId;
    const preserved = active !== null && (sessions ?? []).some((session) => session.id === active);
    const target = preserved ? active : (sessions?.[0]?.id ?? null);
    if (target !== null) {
      this.patch({ activeSessionId: target });
      await this.loadHistory(target);
    }
    if (this.state.status !== 'closing' && this.state.status !== 'error') {
      this.patch({ status: 'ready' });
    }
  }

  /** Create a conversation and make it active. */
  async newConversation(): Promise<void> {
    const created = await this.call<Session>('sessions', 'create', {
      agentId: DESKTOP_AGENT_ID,
      label: 'New chat',
      state: 'idle',
    });
    if (created === undefined) return;
    this.patch({
      conversations: [created, ...this.state.conversations],
      activeSessionId: created.id,
      messagesBySession: { ...this.state.messagesBySession, [created.id]: [] },
      settingsOpen: false,
      sidebarOpen: false,
    });
  }

  /** Select a conversation and replace the transcript with its persisted history. */
  async select(id: string): Promise<void> {
    if (!this.state.conversations.some((session) => session.id === id)) return;
    this.patch({ activeSessionId: id, settingsOpen: false, sidebarOpen: false });
    await this.loadHistory(id);
  }

  /** Rename a conversation in place. */
  async rename(id: string, label: string): Promise<void> {
    const trimmed = label.trim();
    if (trimmed.length === 0) return;
    const updated = await this.call<Session>('sessions', 'rename', { id, label: trimmed });
    if (updated === undefined) return;
    this.patch({
      conversations: this.state.conversations.map((session) =>
        // Never let a rename response change the local id; it is the projection's key.
        session.id === id ? { ...session, label: updated.label ?? trimmed } : session,
      ),
    });
  }

  /** Soft-delete a conversation and select the next available one. */
  async remove(id: string): Promise<void> {
    const removed = await this.call<boolean>('sessions', 'remove', { id });
    if (!removed) return;
    const conversations = this.state.conversations.filter((session) => session.id !== id);
    const nextId = conversations[0]?.id ?? null;
    const messagesBySession = { ...this.state.messagesBySession };
    delete messagesBySession[id];
    const activeRequestIdBySession = { ...this.state.activeRequestIdBySession };
    delete activeRequestIdBySession[id];
    this.patch({
      conversations,
      activeSessionId: nextId,
      messagesBySession,
      activeRequestIdBySession,
    });
    if (nextId !== null) await this.loadHistory(nextId);
  }

  /** Send a prompt in the active conversation. The user row is inserted by the started event. */
  async send(prompt: string): Promise<void> {
    const trimmed = prompt.trim();
    if (trimmed.length === 0) return;
    this.patch({ draft: '' });
    const sessionId = this.state.activeSessionId;
    if (sessionId === null) {
      this.patch({ error: 'Start a new chat before sending a message.' });
      return;
    }
    const requestId = `req_${mintUuid()}`;
    await this.dispatchSend(sessionId, requestId, { prompt: trimmed });
  }

  /** Cancel the active request for the selected conversation. */
  async stop(): Promise<void> {
    const sessionId = this.state.activeSessionId;
    if (sessionId === null || this.api === undefined) return;
    const requestId = this.state.activeRequestIdBySession[sessionId];
    if (requestId === undefined) return;
    const stopped = await this.api.cancel(requestId).catch(() => false);
    if (!stopped) this.patch({ error: 'Could not stop the request.' });
  }

  /** Re-send a failed turn, reusing its persisted user message when available. */
  async retry(rowId?: string): Promise<void> {
    const sessionId = this.state.activeSessionId;
    if (sessionId === null) return;
    const rows = this.state.messagesBySession[sessionId] ?? [];
    const candidates = rows.filter(
      (row) => row.kind === 'error' && row.retry !== undefined,
    );
    const row =
      rowId === undefined
        ? candidates[candidates.length - 1]
        : candidates.find((candidate) => candidate.id === rowId);
    if (row === undefined || row.kind !== 'error' || row.retry === undefined) return;
    const requestId = `req_${mintUuid()}`;
    this.patch({
      messagesBySession: {
        ...this.state.messagesBySession,
        [sessionId]: rows.filter((candidate) => candidate.id !== row.id),
      },
    });
    await this.dispatchSend(sessionId, requestId, row.retry);
  }

  /** Store the composer draft; never a source of truth for messages. */
  setDraft(draft: string): void {
    this.patch({ draft });
  }

  /** Filter the conversation list by label. */
  setFilter(filter: string): void {
    this.patch({ filter });
  }

  /** Show the settings view. */
  openSettings(): void {
    this.patch({ settingsOpen: true });
  }

  /** Return to the chat view. */
  closeSettings(): void {
    this.patch({ settingsOpen: false });
  }

  /** Change the colour scheme. */
  setTheme(theme: DesktopState['theme']): void {
    this.patch({ theme });
  }

  /** Toggle the narrow-window sidebar overlay. */
  toggleSidebar(): void {
    this.patch({ sidebarOpen: !this.state.sidebarOpen });
  }

  /** Choose the connection (and optionally the model) used by subsequent sends. */
  selectConnection(id: string, modelId?: string): void {
    this.patch({
      selectedConnectionId: id,
      ...(modelId === undefined ? {} : { modelId }),
    });
  }

  /**
   * Persist a connection. The API key goes straight to `secrets.put`; only the returned opaque
   * reference is kept in state and sent to `providers.create`.
   */
  async createConnection(input: NewConnectionInput): Promise<void> {
    if (this.api === undefined) return;
    let definitions = this.state.definitions;
    if (definitions.length === 0) {
      const listed = await this.call<ProviderDefinition[]>('definitions', 'list');
      if (listed !== undefined) {
        definitions = listed;
        this.patch({ definitions: listed });
      }
    }
    let definitionId = definitions[0]?.id;
    if (definitionId === undefined) {
      const created = await this.call<ProviderDefinition>('definitions', 'create', {
        type: 'openai-compatible',
        name: 'OpenAI-compatible',
      });
      if (created === undefined) return;
      definitionId = created.id;
      this.patch({ definitions: [...this.state.definitions, created] });
    }

    let credentialRef: string | undefined;
    if (input.apiKey !== undefined && input.apiKey.trim().length > 0) {
      const secret = await this.call<{ credentialRef: string }>('secrets', 'put', {
        secret: input.apiKey,
      });
      if (secret === undefined) return;
      credentialRef = secret.credentialRef;
    }

    const created = await this.call<ProviderConnection>('providers', 'create', {
      providerDefinitionId: definitionId,
      name: input.name,
      ...(input.baseUrl === undefined || input.baseUrl.length === 0
        ? {}
        : { baseUrl: input.baseUrl }),
      ...(credentialRef === undefined ? {} : { credentialRef }),
      modelIds: input.modelIds,
      isDefault: input.isDefault,
      requestConfig: {},
    });
    if (created === undefined) return;
    this.patch({
      connections: [...this.state.connections, created],
      selectedConnectionId: this.state.selectedConnectionId ?? created.id,
      ...(this.state.modelId === null && created.modelIds[0] !== undefined
        ? { modelId: created.modelIds[0] }
        : {}),
    });
  }

  /** Run the provider's own connectivity check and keep the outcome beside the connection. */
  async testConnection(id: string): Promise<void> {
    if (this.api === undefined) return;
    const result = await this.api.call<{ ok: boolean; message: string }>(
      'providers',
      'testConnection',
      { id },
    );
    this.patch({
      testResults: {
        ...this.state.testResults,
        [id]: result.ok
          ? { ok: result.value.ok, message: result.value.message }
          : { ok: false, message: result.error.message },
      },
    });
  }

  /** Apply a `conduit://status` notification; a fresh `ready` reloads authoritative state. */
  private onStatus(status: StatusNotification): void {
    const previous = this.state.status;
    this.patch({
      status: status.state,
      ...(status.message === undefined ? {} : { statusMessage: status.message }),
      ...(status.state === 'error' && status.message !== undefined
        ? { error: status.message }
        : {}),
    });
    // SSE reconnects re-emit `ready`; reload from services so missed events cannot strand rows.
    if (status.state === 'ready' && previous !== 'ready') void this.boot();
  }

  /** Issue `chat.send` and drive RPC-only failures through the same projection as stream failures. */
  private async dispatchSend(
    sessionId: string,
    requestId: string,
    context: PendingRequest,
  ): Promise<void> {
    if (this.api === undefined) return;
    const connectionId = this.state.selectedConnectionId ?? undefined;
    const model = this.state.modelId ?? undefined;
    this.patch({
      error: undefined,
      pendingByRequestId: {
        ...this.state.pendingByRequestId,
        [requestId]: {
          ...context,
          ...(connectionId === undefined ? {} : { connectionId }),
          ...(model === undefined ? {} : { model }),
        },
      },
    });
    const response = await this.api.call<{ messageId?: string; text?: string }>('chat', 'send', {
      sessionId,
      requestId,
      prompt: context.prompt,
      ...(context.userMessageId === undefined ? {} : { userMessageId: context.userMessageId }),
      ...(connectionId === undefined ? {} : { connectionId }),
      ...(model === undefined ? {} : { model }),
    });
    // The core publishes `chat.request.completed` itself; the RPC result is deliberately ignored
    // here so the event stream stays the single source of transcript truth.
    if (response.ok) return;
    if (response.error.code === 'cancelled' || response.error.name === 'AbortError') return;
    this.consume(failureEnvelope(sessionId, requestId, response.error.message));
  }

  /** Typed wrapper that reports failed calls as a visible message and yields `undefined`. */
  private async call<T>(
    service: string,
    method: string,
    args: Record<string, unknown> = {},
  ): Promise<T | undefined> {
    if (this.api === undefined) {
      this.patch({ error: 'Core is not connected.' });
      return undefined;
    }
    const response = await this.api.call<T>(service, method, args);
    if (response.ok) return response.value;
    this.patch({ error: response.error.message });
    return undefined;
  }

  /** Replace persisted history, preserving any live streaming tail for the same session. */
  private async loadHistory(sessionId: string): Promise<void> {
    const history = await this.call<Message[]>('sessions', 'history', { id: sessionId });
    if (history === undefined) return;
    const live = (this.state.messagesBySession[sessionId] ?? []).filter(
      (row) => row.kind === 'assistant' && row.streaming,
    );
    this.patch({
      messagesBySession: {
        ...this.state.messagesBySession,
        [sessionId]: [...history.map(messageToRow), ...live],
      },
    });
  }

  /** Shallow state update followed by a coalesced notification. */
  private patch(partial: Partial<DesktopState>): void {
    this.state = { ...this.state, ...partial };
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      const elapsed = Date.now() - this.lastFlushAt;
      if (elapsed >= FRAME_MS) {
        this.flush();
        return;
      }
      setTimeout(() => this.flush(), FRAME_MS - elapsed);
    });
  }

  private flush(): void {
    this.flushScheduled = false;
    this.lastFlushAt = Date.now();
    for (const listener of this.listeners) listener();
  }
}
