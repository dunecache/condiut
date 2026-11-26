import { randomUUID } from 'node:crypto';
import { ValidationError, type Agent, type ModelRef } from '@conduit/shared';
import { z } from 'zod';

export const modelParametersSchema = z
  .object({
    temperature: z.number().min(0).max(2).optional(),
    maxTokens: z.number().int().positive().optional(),
    topP: z.number().min(0).max(1).optional(),
  })
  .refine(
    (params) =>
      !(
        params.temperature !== undefined &&
        params.temperature > 0 &&
        params.topP !== undefined &&
        params.topP !== 1
      ),
    { message: 'temperature > 0 cannot be combined with a non-default top_p', path: ['topP'] },
  );

export const modelCapabilitiesSchema = z.object({
  contextWindow: z.number().int().positive(),
  toolCalling: z.boolean(),
  vision: z.boolean(),
  streaming: z.boolean(),
});

export const modelEntrySchema = z.object({
  id: z.string(),
  connectionId: z.string(),
  modelId: z.string().min(1),
  parameters: modelParametersSchema,
  capabilities: modelCapabilitiesSchema,
});

export type ModelParameters = z.infer<typeof modelParametersSchema>;
export type ModelCapabilities = z.infer<typeof modelCapabilitiesSchema>;
export type ModelEntry = z.infer<typeof modelEntrySchema>;
export type NewModelEntry = Omit<ModelEntry, 'id'>;

/** Manual model entry per connection — no remote model listing in the MVP. */
export class ModelRegistry {
  private readonly entries = new Map<string, ModelEntry>();

  add(input: NewModelEntry): ModelEntry {
    const entry = modelEntrySchema.parse({ ...input, id: `model_${randomUUID()}` });
    this.entries.set(entry.id, entry);
    return entry;
  }

  modelsOf(connectionId: string): ModelEntry[] {
    return [...this.entries.values()].filter((entry) => entry.connectionId === connectionId);
  }

  supportingToolCalling(): ModelEntry[] {
    return [...this.entries.values()].filter((entry) => entry.capabilities.toolCalling);
  }

  get(id: string): ModelEntry | undefined {
    return this.entries.get(id);
  }

  /** Resolve agent defaults; capability flags gate downstream behavior. */
  resolveDefaults(agent: Pick<Agent, 'model' | 'tools'>): {
    entry?: ModelEntry;
    parameters: ModelParameters;
  } {
    const entry = [...this.entries.values()].find(
      (candidate) => candidate.modelId === agent.model.modelId,
    );
    if (agent.tools.length > 0 && entry !== undefined && !entry.capabilities.toolCalling) {
      throw new ValidationError('model does not support tool calling', {
        details: { modelId: agent.model.modelId },
      });
    }
    return { entry, parameters: entry?.parameters ?? {} };
  }

  resolveForModel(model: ModelRef): ModelEntry | undefined {
    return [...this.entries.values()].find((entry) => entry.modelId === model.modelId);
  }
}
