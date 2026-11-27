import { createId, NotFoundError, type Message, type Session } from '@conduit/shared';
import {
  createMessagesRepository,
  createSessionsRepository,
  messages as messagesTable,
  sessions as sessionsTable,
  type ConduitDatabase,
} from '@conduit/persistence';
import { EventBus } from '@conduit/runtime';

export interface CreateSessionInput {
  agentId: string;
  label?: string;
  workspaceId?: string;
}

interface MessageRow {
  id: string;
  sessionId: string;
  role: string;
  content: string;
  metadata: string;
  createdAt: string;
  updatedAt: string;
}

/** Map a persisted row to the domain Message (metadata is stored as JSON text). */
function toMessage(row: MessageRow): Message {
  return {
    id: row.id as Message['id'],
    sessionId: row.sessionId as Message['sessionId'],
    role: row.role as Message['role'],
    content: row.content,
    metadata: JSON.parse(row.metadata) as Record<string, unknown>,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Create/list/resume/close sessions and append messages. No LLM calls (M2/M3). */
export class SessionManager {
  private readonly sessions: ReturnType<typeof createSessionsRepository>;
  private readonly messages: ReturnType<typeof createMessagesRepository>;

  constructor(
    db: ConduitDatabase,
    private readonly events: EventBus,
  ) {
    this.sessions = createSessionsRepository(db);
    this.messages = createMessagesRepository(db);
  }

  async create(input: CreateSessionInput): Promise<Session> {
    const now = new Date().toISOString();
    const session = (await this.sessions.create({
      id: createId('session'),
      agentId: input.agentId,
      label: input.label ?? null,
      workspaceId: input.workspaceId ?? null,
      state: 'idle',
      createdAt: now,
      updatedAt: now,
    })) as Session;
    this.events.publish('session.created', { sessionId: session.id, agentId: session.agentId });
    return session;
  }

  async list(agentId?: string): Promise<Session[]> {
    const rows =
      agentId === undefined
        ? await this.sessions.list({ limit: 1000 })
        : await this.sessions.listBy(sessionsTable.agentId, agentId, { limit: 1000 });
    return rows as Session[];
  }

  async get(id: string): Promise<Session> {
    const session = await this.sessions.findById(id);
    if (session === undefined) throw new NotFoundError('session not found', { details: { id } });
    return session as Session;
  }

  async state(id: string): Promise<Session['state']> {
    return (await this.get(id)).state;
  }

  /** Rename a conversation by updating its human-readable label. */
  async rename(id: string, label: string): Promise<Session> {
    const session = (await this.sessions.update(id, { label })) as Session | undefined;
    if (session === undefined) throw new NotFoundError('session not found', { details: { id } });
    return session;
  }

  async resume(id: string): Promise<Session> {
    const session = (await this.sessions.update(id, { state: 'idle' })) as Session | undefined;
    if (session === undefined) throw new NotFoundError('session not found', { details: { id } });
    this.events.publish('session.resumed', { sessionId: session.id });
    return session;
  }

  async close(id: string): Promise<Session> {
    const session = (await this.sessions.update(id, { state: 'closed' })) as Session | undefined;
    if (session === undefined) throw new NotFoundError('session not found', { details: { id } });
    this.events.publish('session.closed', { sessionId: session.id });
    return session;
  }

  async appendMessage(sessionId: string, role: Message['role'], content: string): Promise<Message> {
    await this.get(sessionId);
    const now = new Date().toISOString();
    const message = toMessage(
      await this.messages.create({
        id: createId('message'),
        sessionId,
        role,
        content,
        metadata: '{}',
        createdAt: now,
        updatedAt: now,
      }),
    );
    this.events.publish('message.appended', {
      sessionId: sessionId as Message['sessionId'],
      messageId: message.id,
    });
    return message;
  }

  async history(sessionId: string): Promise<Message[]> {
    await this.get(sessionId);
    const rows = await this.messages.listBy(messagesTable.sessionId, sessionId, { limit: 100_000 });
    return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(toMessage);
  }
}
