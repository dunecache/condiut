import { ConduitError, ERROR_CODES, type Message } from '@conduit/shared';
import type { EventBus } from '@conduit/runtime';
import type { ProviderService } from '../providers/service.js';
import type { SessionManager } from '../sessions/manager.js';

/** Structural mirror of the API contract — core must not import `@conduit/api` (AGENTS.md §5). */
export interface ChatSendInput {
  sessionId: string;
  requestId: string;
  prompt: string;
  userMessageId?: string;
  connectionId?: string;
  model?: string;
  parameters?: Record<string, unknown>;
}

export interface ChatSendResult {
  messageId?: string;
  text: string;
  usage: { inputTokens: number; outputTokens: number; cachedTokens: number };
  finishReason: string;
}

export interface ChatServiceDeps {
  sessions: SessionManager;
  providers: ProviderService;
  events: EventBus;
}

/**
 * Plain model chat for the desktop MVP. Deliberately separate from the agent execution engine:
 * it assembles context from persisted history, streams through the existing provider service, and
 * persists both sides of the exchange. No tools, permissions or approvals are involved.
 */
export class ChatService {
  private readonly controllers = new Map<string, AbortController>();

  constructor(private readonly deps: ChatServiceDeps) {}

  /** Send one user turn and stream the assistant reply; `requestId` is client-minted. */
  async send(input: ChatSendInput): Promise<ChatSendResult> {
    const existing = await this.deps.sessions.history(input.sessionId);
    let user: Message;
    let history: Message[];
    if (input.userMessageId !== undefined) {
      const found = existing.find((message) => message.id === input.userMessageId);
      if (found === undefined) {
        throw new ConduitError(ERROR_CODES.NOT_FOUND, 'retry message not found', {
          details: { sessionId: input.sessionId, userMessageId: input.userMessageId },
        });
      }
      user = found;
      history = existing;
    } else {
      user = await this.deps.sessions.appendMessage(input.sessionId, 'user', input.prompt);
      history = [...existing, user];
    }

    this.deps.events.publish('chat.request.started', {
      sessionId: input.sessionId,
      requestId: input.requestId,
      userMessageId: user.id,
    });

    const messages = history
      .filter((message) => message.role === 'user' || message.role === 'assistant' || message.role === 'system')
      .map((message) => ({ role: message.role as 'user' | 'assistant' | 'system', content: message.content }));

    const controller = new AbortController();
    this.controllers.set(input.requestId, controller);
    try {
      // ProviderService.stream publishes `stream.*` deltas and records usage.
      const result = await this.deps.providers.stream(
        {
          connectionId: input.connectionId,
          model: input.model,
          messages,
          parameters: input.parameters,
          sessionId: input.sessionId,
        },
        controller.signal,
      );
      const assistant = await this.deps.sessions.appendMessage(
        input.sessionId,
        'assistant',
        result.text,
      );
      this.deps.events.publish('chat.request.completed', {
        sessionId: input.sessionId,
        requestId: input.requestId,
        messageId: assistant.id,
        usage: result.usage,
      });
      return { ...result, messageId: assistant.id };
    } catch (cause) {
      const error =
        cause instanceof ConduitError
          ? cause
          : new ConduitError(
              ERROR_CODES.INTERNAL,
              cause instanceof Error ? cause.message : 'chat request failed',
              { cause },
            );
      const aborted =
        error.code === ERROR_CODES.PROVIDER_ABORTED ||
        error.code === ERROR_CODES.CANCELLED ||
        (cause instanceof Error && cause.name === 'AbortError');
      if (aborted) {
        // The client already holds the streamed deltas in its row; no partial message is persisted.
        this.deps.events.publish('chat.request.cancelled', {
          sessionId: input.sessionId,
          requestId: input.requestId,
        });
        throw new ConduitError(ERROR_CODES.CANCELLED, 'generation stopped');
      }
      this.deps.events.publish('chat.request.failed', {
        sessionId: input.sessionId,
        requestId: input.requestId,
        error: error.toJSON(),
      });
      throw error;
    } finally {
      this.controllers.delete(input.requestId);
    }
  }

  /** Abort an in-flight request by its opaque id. Returns false when nothing was active. */
  cancel(requestId: string): boolean {
    const controller = this.controllers.get(requestId);
    if (controller === undefined) return false;
    controller.abort();
    return true;
  }
}
