import { describe, expect, it } from 'vitest';
import { createSpawnAgentTool, spawnAgentInputSchema } from './spawn-agent.js';
import { createWaitAgentTool } from './wait-agent.js';

describe('delegation tool contracts', () => {
  it('validates spawn input with actionable errors', () => {
    expect(
      spawnAgentInputSchema.safeParse({
        name: '',
        systemPrompt: 'p',
        prompt: 'q',
        parentSessionId: 's',
      }).success,
    ).toBe(false);
    expect(
      spawnAgentInputSchema.safeParse({
        name: 'dev',
        systemPrompt: 'p',
        prompt: 'q',
        parentSessionId: 's',
      }).success,
    ).toBe(true);
  });

  it('spawns with explicit config and returns a live child session in background mode', async () => {
    let received: Record<string, unknown> = {};
    const tool = createSpawnAgentTool({
      spawn: async (input) => {
        received = input as Record<string, unknown>;
        return { childSessionId: 'sess_child', status: 'running' };
      },
    });
    const result = await tool.execute(
      {
        name: 'dev',
        systemPrompt: 'own prompt',
        prompt: 'edit',
        parentSessionId: 'sess_parent',
        background: true,
        depth: 0,
      },
      { workspaceRoot: '/tmp' },
    );
    expect(result.status).toBe('running');
    expect(received['systemPrompt']).toBe('own prompt');
  });

  it('returns structured child results including failures', async () => {
    const tool = createWaitAgentTool({
      wait: async () => [
        {
          childSessionId: 'sess_child',
          status: 'failed',
          finalResult: '',
          artifacts: [],
          error: 'boom',
        },
      ],
    });
    const result = await tool.execute(
      { sessionIds: ['sess_child'], timeoutMs: 100 },
      { workspaceRoot: '/tmp' },
    );
    expect(result.children[0]).toMatchObject({ status: 'failed', error: 'boom' });
  });
});
