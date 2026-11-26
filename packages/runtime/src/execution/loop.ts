import { CancellationError, ConduitError, type SerializedError } from '@conduit/shared';
import type { AdapterUsage, CompletionResult } from '../llm/index.js';
import { EventBus } from '../events/bus.js';
import { createExecutionLogger, recordFailure, type Logger } from './observability.js';
import { RunLifecycle, type RunState } from './lifecycle.js';

export interface LoopMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}

/** Structural tool result — runtime never imports the tools package (AGENTS.md §5). */
export interface LoopToolResult {
  ok: boolean;
  output: unknown;
  error?: { code: string; message: string };
}

export interface LoopDeps {
  events: EventBus;
  lifecycle: RunLifecycle;
  complete(input: {
    model: string;
    messages: LoopMessage[];
    parameters?: Record<string, unknown>;
    signal?: AbortSignal;
  }): Promise<CompletionResult>;
  executeTool(name: string, input: Record<string, unknown>): Promise<LoopToolResult>;
  recordMessage(sessionId: string, role: LoopMessage['role'], content: string): Promise<void>;
  maxIterations?: number;
  logger?: Logger;
}

export interface LoopInput {
  sessionId: string;
  taskId?: string;
  systemPrompt: string;
  prompt: string;
  model: string;
  parameters?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface LoopResult {
  runId: string;
  state: RunState['state'];
  text: string;
  messages: LoopMessage[];
  usage: AdapterUsage;
  failureReason?: string;
}

/** Re-read the signal (TS narrowing does not survive across awaits). */
function isAborted(signal?: AbortSignal): boolean {
  return signal !== undefined && signal.aborted;
}

function failure(error: unknown): SerializedError {
  if (error instanceof ConduitError) return error.toJSON();
  return new ConduitError(
    'internal',
    error instanceof Error ? error.message : 'execution failed',
  ).toJSON();
}

/**
 * Prompt → provider stream → tool calls → structured results → stop.
 * Every turn is recorded and every state transition is persisted by the lifecycle.
 */
export async function runAgentLoop(input: LoopInput, deps: LoopDeps): Promise<LoopResult> {
  const logger = deps.logger ?? createExecutionLogger('loop');
  const run = await deps.lifecycle.create(input.sessionId, input.taskId);
  await deps.lifecycle.transition(run.id, 'QUEUED');
  await deps.lifecycle.transition(run.id, 'RUNNING');

  const messages: LoopMessage[] = [
    { role: 'system', content: input.systemPrompt },
    { role: 'user', content: input.prompt },
  ];
  await deps.recordMessage(input.sessionId, 'user', input.prompt);

  let text = '';
  let usage: AdapterUsage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0 };
  const maxIterations = deps.maxIterations ?? 10;

  try {
    for (let iteration = 0; iteration < maxIterations; iteration += 1) {
      if (input.signal?.aborted === true) throw new CancellationError();
      await deps.lifecycle.transition(run.id, 'STREAMING');
      const result = await deps.complete({
        model: input.model,
        messages,
        parameters: input.parameters,
        signal: input.signal,
      });
      usage = {
        inputTokens: usage.inputTokens + result.usage.inputTokens,
        outputTokens: usage.outputTokens + result.usage.outputTokens,
        cachedTokens: usage.cachedTokens + result.usage.cachedTokens,
      };
      if (result.text.length > 0) {
        text = result.text;
        messages.push({ role: 'assistant', content: result.text });
        await deps.recordMessage(input.sessionId, 'assistant', result.text);
        deps.events.publish('stream.text.delta', {
          sessionId: input.sessionId as import('@conduit/shared').SessionId,
          text: result.text,
        });
      }

      // A provider may finish its current turn while the caller aborts mid-stream.
      if (isAborted(input.signal)) throw new CancellationError();

      if (result.toolCalls.length === 0) {
        await deps.lifecycle.transition(run.id, 'COMPLETED');
        return { runId: run.id, state: 'COMPLETED', text, messages, usage };
      }

      await deps.lifecycle.transition(run.id, 'WAITING_FOR_TOOL');
      for (const call of result.toolCalls) {
        deps.events.publish('stream.toolcall.end', {
          sessionId: input.sessionId as import('@conduit/shared').SessionId,
          toolCall: call,
        });
        deps.events.publish('tool.call.started', { runId: run.id, tool: call.name });
        const outcome = await deps.executeTool(call.name, call.arguments);
        if (outcome.ok) {
          deps.events.publish('tool.call.completed', { runId: run.id, tool: call.name, ok: true });
        } else {
          deps.events.publish('tool.call.failed', {
            runId: run.id,
            tool: call.name,
            error: new ConduitError('tool', outcome.error?.message ?? 'tool failed').toJSON(),
          });
        }
        const content = JSON.stringify({ tool: call.name, result: outcome.output });
        messages.push({ role: 'tool', content });
        await deps.recordMessage(input.sessionId, 'tool', content);
      }
      await deps.lifecycle.transition(run.id, 'RUNNING');
    }

    const reason = `max iterations (${maxIterations}) reached`;
    await deps.lifecycle.transition(run.id, 'FAILED', reason);
    recordFailure(logger, {
      runId: run.id,
      reason,
      error: failure(new ConduitError('domain', reason)),
    });
    return { runId: run.id, state: 'FAILED', text, messages, usage, failureReason: reason };
  } catch (cause) {
    const error = failure(cause);
    const cancelled = cause instanceof CancellationError || input.signal?.aborted === true;
    const state = cancelled ? 'CANCELLED' : 'FAILED';
    await deps.lifecycle.transition(run.id, state, error.message);
    recordFailure(logger, { runId: run.id, reason: error.message, error });
    return { runId: run.id, state, text, messages, usage, failureReason: error.message };
  }
}
