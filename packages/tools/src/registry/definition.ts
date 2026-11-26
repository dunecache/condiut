import type { z } from 'zod';
import type { ApprovalDecision, ApprovalRequest } from '../permissions/approvals.js';

export interface ToolContext {
  sessionId?: string;
  /** Every path-based tool resolves against this root (M5 replaces it with a worktree). */
  workspaceRoot: string;
  signal?: AbortSignal;
  requestApproval?: (request: ApprovalRequest) => Promise<ApprovalDecision>;
}

/** Contract consumed by permissions (M3), delegation (M4), custom tools and MCP (M6). */
export interface ToolDefinition<I, O> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodType<I>;
  execute(input: I, context: ToolContext): Promise<O> | O;
}

export interface ToolExecutionResult {
  toolName: string;
  ok: boolean;
  output: unknown;
  error?: { code: string; message: string };
  durationMs: number;
}

export interface ToolExecutionRecord {
  sessionId?: string;
  toolName: string;
  inputHash: string;
  ok: boolean;
  durationMs: number;
  error?: string;
}
