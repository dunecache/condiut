import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentsRepository } from '@conduit/persistence';
import { createFixtureFetch } from '@conduit/providers';
import { afterEach, describe, expect, it } from 'vitest';
import { createConduitCore } from '../src/index.js';

interface ChatLike {
  send(input: {
    sessionId: string;
    requestId: string;
    prompt: string;
    userMessageId?: string;
    connectionId?: string;
    model?: string;
  }): Promise<{ text: string; messageId?: string }>;
  cancel(requestId: string): Promise<boolean>;
}
interface SessionsLike {
  create(input: { agentId: string; label?: string }): Promise<{ id: string }>;
  history(id: string): Promise<Array<{ role: string; content: string }>>;
  rename(id: string, label: string): Promise<{ label?: string }>;
  remove(id: string): Promise<boolean>;
  list(): Promise<Array<{ id: string; label?: string }>>;
}
interface ProvidersLike {
  create(input: {
    providerDefinitionId: string;
    name: string;
    baseUrl: string;
    modelIds: string[];
  }): Promise<{ id: string }>;
}

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

async function seedAgent(core: ReturnType<typeof createConduitCore>): Promise<void> {
  const now = '2026-01-01T00:00:00.000Z';
  await createAgentsRepository(core.handle.db).create({
    id: 'agent_chat',
    name: 'chat',
    description: '',
    prompt: '',
    providerConnectionId: 'conn_chat',
    model: '{}',
    tools: '[]',
    permissions: '[]',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  });
}

describe('M9 core chat surface', () => {
  it('streams a chat turn, persists both messages, and restores after restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'conduit-chat-restart-'));
    created.push(dir);
    const fixture = createFixtureFetch('stream');
    const first = createConduitCore({ dataDir: dir, fetch: fixture.fetch });
    await seedAgent(first);
    const definition = await first.registry.createDefinition({
      type: 'openai-compatible',
      name: 'OpenAI-compatible',
    });
    const connection = await (first.services.providers as ProvidersLike).create({
      providerDefinitionId: definition.id,
      name: 'fixture',
      baseUrl: 'https://fixture.example/v1',
      modelIds: ['gpt-5'],
    });
    const sessions = first.services.sessions as SessionsLike;
    const session = await sessions.create({ agentId: 'agent_chat', label: 'First chat' });
    const chat = first.services.chat as ChatLike;

    const result = await chat.send({
      sessionId: session.id,
      requestId: 'req_chat_1',
      prompt: 'hello',
      connectionId: connection.id,
      model: 'gpt-5',
    });
    expect(result.text).toBe('Hello world');
    expect(result.messageId).toMatch(/^msg_/);
    expect((await sessions.history(session.id)).map((message) => [message.role, message.content])).toEqual([
      ['user', 'hello'],
      ['assistant', 'Hello world'],
    ]);
    await sessions.rename(session.id, 'Renamed chat');
    first.close();

    const second = createConduitCore({ dataDir: dir, fetch: fixture.fetch });
    const reloaded = second.services.sessions as SessionsLike;
    const listed = await reloaded.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.label).toBe('Renamed chat');
    expect(await reloaded.history(session.id)).toHaveLength(2);

    // Soft delete hides the conversation but keeps the history row intact.
    expect(await reloaded.remove(session.id)).toBe(true);
    expect(await reloaded.list()).toHaveLength(0);
    expect(await reloaded.history(session.id)).toHaveLength(2);
    await second.close();
  });
});
