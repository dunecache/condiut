import { createHash } from 'node:crypto';
import {
  ApprovalFlow,
  ToolExecutor,
  ToolRegistry,
  evaluatePermission,
  filesystemTools,
  gitTools,
  searchTools,
  terminalTools,
  type ApprovalResolution,
} from '@conduit/tools';
import { EventBus, RunLifecycle, runAgentLoop, type LoopResult } from '@conduit/runtime';
import {
  createApprovalsRepository,
  createToolExecutionsRepository,
  type ConduitDatabase,
} from '@conduit/persistence';
import type { PermissionRule } from '@conduit/shared';
import { AgentManager } from '../agents/manager.js';
import { resolveAgentConfig } from '../agents/resolution.js';
import { ProviderService } from '../providers/service.js';
import { SessionManager } from '../sessions/manager.js';

export interface EngineDeps {
  db: ConduitDatabase;
  events: EventBus;
  agents: AgentManager;
  sessions: SessionManager;
  providers: ProviderService;
  workspaceRoot: string;
}

/** Single-agent execution engine: owns tool access, approvals, and the loop. */
export class EngineService {
  readonly tools: ToolRegistry;
  readonly executor: ToolExecutor;
  readonly approvals: ApprovalFlow;
  readonly lifecycle: RunLifecycle;
  private activeRules: PermissionRule[] = [];
  private activeSessionId = '';
  private readonly approvalRepo: ReturnType<typeof createApprovalsRepository>;

  constructor(private readonly deps: EngineDeps) {
    this.tools = new ToolRegistry();
    for (const tool of [...filesystemTools, ...terminalTools, ...gitTools, ...searchTools]) {
      this.tools.register(tool);
    }
    this.approvalRepo = createApprovalsRepository(deps.db);
    this.approvals = new ApprovalFlow({
      emit: (request) =>
        deps.events.publish('permission.request.raised', {
          requestId: request.id,
          sessionId: request.sessionId,
          tool: request.tool,
        }),
      audit: async (record) => {
        const now = new Date().toISOString();
        await this.approvalRepo.create({
          id: `approval_${createHash('sha256').update(record.requestId).digest('hex').slice(0, 16)}`,
          sessionId: record.sessionId,
          toolName: record.tool,
          decision: record.decision === 'approved' ? 'approved' : 'denied',
          requestedAt: now,
          resolvedAt: record.resolvedAt,
          createdAt: now,
          updatedAt: now,
        });
      },
    });
    this.lifecycle = new RunLifecycle(deps.db, deps.events);
    this.executor = new ToolExecutor({
      registry: this.tools,
      history: async (record) => {
        const now = new Date().toISOString();
        const toolExecutionRepo = createToolExecutionsRepository(deps.db);
        await toolExecutionRepo.create({
          id: `tool_${createHash('sha256').update(`${record.toolName}${record.inputHash}${now}`).digest('hex').slice(0, 16)}`,
          sessionId: this.activeSessionId,
          toolName: record.toolName,
          input: record.inputHash,
          output: null,
          outcome: record.ok ? 'ok' : 'failed',
          durationMs: record.durationMs,
          createdAt: now,
          updatedAt: now,
        });
      },
      checkAccess: (toolName, input) => this.checkAccess(toolName, input),
    });
  }

  private async checkAccess(
    toolName: string,
    input: unknown,
  ): Promise<{ allowed: boolean; reason?: string }> {
    const decision = evaluatePermission(this.activeRules, {
      tool: toolName,
      resource: JSON.stringify(input ?? {}),
    });
    if (decision.effect === 'deny')
      return { allowed: false, reason: `permission denied for ${toolName}` };
    if (decision.effect === 'allow') return { allowed: true };
    const resolution = await this.approvals.request({
      sessionId: this.activeSessionId,
      tool: toolName,
      inputHash: createHash('sha256')
        .update(JSON.stringify(input ?? {}))
        .digest('hex'),
      rule: decision.rule?.tool ?? 'ask',
      scope: 'once',
    });
    return {
      allowed: resolution.decision === 'approved',
      ...(resolution.decision === 'denied' ? { reason: 'approval denied or timed out' } : {}),
    };
  }

  /** Run one agent task; rules come from the resolved definition, never from tool output. */
  async execute(input: {
    agentId: string;
    sessionId?: string;
    prompt: string;
    taskId?: string;
    signal?: AbortSignal;
  }): Promise<LoopResult & { sessionId: string }> {
    const agent = await this.deps.agents.get(input.agentId);
    const config = resolveAgentConfig(agent);
    const sessionId =
      input.sessionId ?? (await this.deps.sessions.create({ agentId: agent.id })).id;
    this.activeRules = config.permissions;
    this.activeSessionId = sessionId;

    const result = await runAgentLoop(
      {
        sessionId,
        taskId: input.taskId,
        systemPrompt: config.prompt,
        prompt: input.prompt,
        model: config.model.modelId,
        parameters: config.modelParameters,
        signal: input.signal,
      },
      {
        events: this.deps.events,
        lifecycle: this.lifecycle,
        complete: ({ model, messages, parameters }) =>
          this.deps.providers.complete({
            connectionId: agent.providerConnectionId,
            model,
            messages,
            parameters: { ...config.modelParameters, ...parameters },
            sessionId,
          }),
        executeTool: (name, toolInput) =>
          this.executor.execute(name, toolInput, {
            workspaceRoot: this.deps.workspaceRoot,
            signal: input.signal,
          }),
        recordMessage: async (sid, role, content) => {
          await this.deps.sessions.appendMessage(sid, role, content);
        },
        maxIterations: config.executionConfig.maxIterations,
      },
    );
    return { ...result, sessionId };
  }

  /** Client-side approval resolution over the event bus. */
  resolveApproval(resolution: ApprovalResolution): boolean {
    const ok = this.approvals.resolve(resolution);
    if (ok) {
      this.deps.events.publish('permission.request.resolved', {
        requestId: resolution.requestId,
        decision: resolution.decision,
      });
    }
    return ok;
  }

  pendingApprovals() {
    return this.approvals.pendingRequests();
  }
}
