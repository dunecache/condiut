import { describe, expect, it } from 'vitest';
import { agentSchema, sessionIdSchema, createId, taskIdSchema } from './index.js';

describe('prefixed IDs', () => {
  it('generates IDs with the correct prefix', () => {
    expect(createId('agent')).toMatch(/^agent_/);
    expect(createId('session')).toMatch(/^sess_/);
    expect(createId('task')).toMatch(/^task_/);
  });

  it('rejects an ID from a different entity', () => {
    expect(sessionIdSchema.safeParse('agent_123').success).toBe(false);
    expect(taskIdSchema.safeParse('task_123').success).toBe(true);
  });

  it('keeps Agent and Session structurally distinct', () => {
    const agent = agentSchema.parse({
      id: createId('agent'),
      name: 'writer',
      description: '',
      prompt: 'write',
      providerConnectionId: 'conn_1',
      model: { providerType: 'openai', modelId: 'gpt' },
      tools: [],
      permissions: [],
      status: 'active',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    // @ts-expect-error a session ID is not assignable to an agent ID
    const wrong: typeof agent = { ...agent, id: 'sess_1' };
    expect(wrong.id).toBe('sess_1');
  });
});
