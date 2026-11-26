import { ValidationError, type Agent } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { ModelRegistry } from './registry.js';

const capabilities = { contextWindow: 128_000, toolCalling: true, vision: false, streaming: true };

describe('model registry', () => {
  it('gates downstream behavior on capability flags', () => {
    const registry = new ModelRegistry();
    const model = registry.add({
      connectionId: 'conn_1',
      modelId: 'gpt-5',
      capabilities,
      parameters: { temperature: 0.2, maxTokens: 4096 },
    });
    expect(registry.modelsOf('conn_1')).toHaveLength(1);
    expect(registry.supportingToolCalling().map((m) => m.id)).toContain(model.id);

    const noTools = registry.add({
      connectionId: 'conn_1',
      modelId: 'plain',
      capabilities: { ...capabilities, toolCalling: false },
      parameters: {},
    });
    const agent = {
      model: { providerType: 'openai', modelId: 'plain' },
      tools: ['fs.read'],
    } as Pick<Agent, 'model' | 'tools'>;
    expect(() => registry.resolveDefaults(agent)).toThrow(ValidationError);
    expect(
      registry.resolveDefaults({
        ...agent,
        model: { providerType: 'openai', modelId: model.modelId },
      }).parameters.maxTokens,
    ).toBe(4096);
    expect(noTools.capabilities.toolCalling).toBe(false);
  });

  it('rejects invalid parameter combinations with field errors', () => {
    const registry = new ModelRegistry();
    expect(() =>
      registry.add({
        connectionId: 'conn_1',
        modelId: 'm',
        capabilities,
        parameters: { temperature: 0.8, topP: 0.5 },
      }),
    ).toThrow(/top_p/);
  });
});
