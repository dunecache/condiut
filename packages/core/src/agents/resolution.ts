import type { Agent, ModelRef, PermissionRule } from '@conduit/shared';

/** Overrides a task or (later) a spawn request may supply. Omission means inherit. */
export interface ConfigOverride {
  model?: ModelRef;
  modelParameters?: Agent['modelParameters'];
  tools?: string[];
  permissions?: PermissionRule[];
  executionConfig?: Agent['executionConfig'];
  prompt?: string;
}

export interface EffectiveConfig {
  prompt: string;
  providerConnectionId: Agent['providerConnectionId'];
  model: ModelRef;
  modelParameters: NonNullable<Agent['modelParameters']>;
  tools: string[];
  permissions: PermissionRule[];
  executionConfig: Required<NonNullable<Agent['executionConfig']>>;
  /** Fresh context by default (M4): inheritance never copies a parent's runtime values. */
  inheritContext: boolean;
}

/**
 * Pure resolver: definition defaults → task overrides → explicit spawn overrides.
 * An omitted field always inherits from the definition, never from a parent execution.
 */
export function resolveAgentConfig(
  definition: Agent,
  overrides: ConfigOverride[] = [],
): EffectiveConfig {
  const merged: ConfigOverride = {};
  for (const override of overrides) {
    for (const [key, value] of Object.entries(override)) {
      if (value !== undefined) Object.assign(merged, { [key]: value });
    }
  }
  return {
    prompt: merged.prompt ?? definition.prompt,
    providerConnectionId: definition.providerConnectionId,
    model: merged.model ?? definition.model,
    modelParameters: merged.modelParameters ?? definition.modelParameters ?? {},
    tools: merged.tools ?? definition.tools,
    permissions: merged.permissions ?? definition.permissions,
    executionConfig: {
      timeoutMs:
        merged.executionConfig?.timeoutMs ?? definition.executionConfig?.timeoutMs ?? 60_000,
      maxIterations:
        merged.executionConfig?.maxIterations ?? definition.executionConfig?.maxIterations ?? 10,
      budgetTokens:
        merged.executionConfig?.budgetTokens ?? definition.executionConfig?.budgetTokens ?? 0,
    },
    inheritContext: false,
  };
}
