import type { Agent } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { resolveAgentConfig } from './resolution.js';

const definition = {
  id: 'agent_1',
  name: 'writer',
  description: '',
  prompt: 'base prompt',
  providerConnectionId: 'conn_1',
  model: { providerType: 'openai', modelId: 'gpt-5' },
  modelParameters: { temperature: 0.2, maxTokens: 1000 },
  tools: ['fs.read'],
  skills: [],
  permissions: [{ tool: 'fs.read', effect: 'allow', resources: ['*'] }],
  executionConfig: { timeoutMs: 30_000, maxIterations: 5 },
  status: 'active',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as Agent;

describe('agent config resolution', () => {
  it('inherits omitted fields from the definition', () => {
    const resolved = resolveAgentConfig(definition);
    expect(resolved.prompt).toBe('base prompt');
    expect(resolved.tools).toEqual(['fs.read']);
    expect(resolved.modelParameters).toEqual({ temperature: 0.2, maxTokens: 1000 });
    expect(resolved.executionConfig.maxIterations).toBe(5);
    expect(resolved.inheritContext).toBe(false);
  });

  it('applies task overrides then spawn overrides, with later values winning', () => {
    const resolved = resolveAgentConfig(definition, [
      { prompt: 'task prompt', tools: ['fs.read', 'fs.write'] },
      { model: { providerType: 'openai', modelId: 'gpt-6' }, tools: ['term.exec'] },
    ]);
    expect(resolved.prompt).toBe('task prompt');
    expect(resolved.model.modelId).toBe('gpt-6');
    expect(resolved.tools).toEqual(['term.exec']);
    expect(resolved.executionConfig.timeoutMs).toBe(30_000);
  });

  it('uses safe defaults when the definition omits execution config', () => {
    const bare = { ...definition, modelParameters: undefined, executionConfig: undefined } as Agent;
    const resolved = resolveAgentConfig(bare);
    expect(resolved.executionConfig).toEqual({
      timeoutMs: 60_000,
      maxIterations: 10,
      budgetTokens: 0,
    });
  });
});
