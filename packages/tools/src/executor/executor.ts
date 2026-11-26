import { createHash } from 'node:crypto';
import { CancellationError, ToolError, type SerializedError } from '@conduit/shared';
import type {
  ToolContext,
  ToolDefinition,
  ToolExecutionRecord,
  ToolExecutionResult,
} from '../registry/definition.js';

export interface ExecutorDeps {
  registry: { get(name: string): ToolDefinition<unknown, unknown> | undefined };
  history: (record: ToolExecutionRecord) => Promise<void>;
  checkAccess?: (
    toolName: string,
    input: unknown,
    context: ToolContext,
  ) => Promise<{ allowed: boolean; reason?: string }>;
  defaultTimeoutMs?: number;
}

function serialize(error: unknown): SerializedError {
  if (error instanceof ToolError || error instanceof CancellationError) return error.toJSON();
  return new ToolError(error instanceof Error ? error.message : 'tool execution failed').toJSON();
}

/** Validates inputs, enforces access, bounds execution time, and appends history. */
export class ToolExecutor {
  constructor(private readonly deps: ExecutorDeps) {}

  async execute(
    toolName: string,
    rawInput: unknown,
    context: ToolContext,
  ): Promise<ToolExecutionResult> {
    const started = Date.now();
    const tool = this.deps.registry.get(toolName);
    const inputHash = createHash('sha256')
      .update(JSON.stringify(rawInput ?? {}))
      .digest('hex');
    if (tool === undefined)
      return this.fail(
        context.sessionId,
        toolName,
        inputHash,
        started,
        new ToolError(`unknown tool: ${toolName}`),
      );

    const parsed = tool.inputSchema.safeParse(rawInput);
    if (!parsed.success) {
      return this.fail(
        context.sessionId,
        toolName,
        inputHash,
        started,
        new ToolError(`invalid tool input: ${parsed.error.message}`),
      );
    }

    if (this.deps.checkAccess !== undefined) {
      const access = await this.deps.checkAccess(toolName, parsed.data, context);
      if (!access.allowed) {
        return this.fail(
          context.sessionId,
          toolName,
          inputHash,
          started,
          new ToolError(access.reason ?? 'tool denied'),
        );
      }
    }

    const timeoutMs = this.deps.defaultTimeoutMs ?? 30_000;
    try {
      const output = await Promise.race([
        Promise.resolve(tool.execute(parsed.data, context)),
        new Promise<never>((_, reject) => {
          const timer = setTimeout(
            () => reject(new ToolError(`tool timed out after ${timeoutMs}ms`)),
            timeoutMs,
          );
          context.signal?.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              reject(new CancellationError('tool aborted'));
            },
            { once: true },
          );
        }),
      ]);
      const result = { toolName, ok: true, output, durationMs: Date.now() - started };
      await this.deps.history({
        sessionId: context.sessionId,
        toolName,
        inputHash,
        ok: true,
        durationMs: result.durationMs,
      });
      return result;
    } catch (cause) {
      return this.fail(context.sessionId, toolName, inputHash, started, cause);
    }
  }

  private async fail(
    sessionId: string | undefined,
    toolName: string,
    inputHash: string,
    started: number,
    cause: unknown,
  ): Promise<ToolExecutionResult> {
    const error = serialize(cause);
    await this.deps.history({
      sessionId,
      toolName,
      inputHash,
      ok: false,
      durationMs: Date.now() - started,
      error: error.message,
    });
    return {
      toolName,
      ok: false,
      output: null,
      error: { code: error.code, message: error.message },
      durationMs: Date.now() - started,
    };
  }
}
