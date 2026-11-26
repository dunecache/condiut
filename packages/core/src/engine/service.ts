import { createHash } from 'node:crypto';
import {
  ApprovalFlow,
  ToolExecutor,
  ToolRegistry,
  createSpawnAgentTool,
  createWaitAgentTool,
  createWorkspaceInfoTool,
  evaluatePermission,
  filesystemTools,
  gitTools,
  searchTools,
  terminalTools,
  type ApprovalResolution,
  type ChildResult,
  type SpawnAgentToolInput,
} from '@conduit/tools';
import { EventBus, RunLifecycle, runAgentLoop, type LoopResult } from '@conduit/runtime';
import {
  createApprovalsRepository,
  createTasksRepository,
  createToolExecutionsRepository,
  type ConduitDatabase,
} from '@conduit/persistence';
import { ConduitError, type PermissionRule } from '@conduit/shared';
import { AgentManager } from '../agents/manager.js';
import { resolveAgentConfig } from '../agents/resolution.js';
import {
  CancelCascade,
  ChildRegistry,
  ChildScheduler,
  DEFAULT_LIMITS,
  assertBudget,
  assertDepth,
  type LimitConfig,
} from '../orchestration/index.js';
import { ProviderService } from '../providers/service.js';
import { SessionManager } from '../sessions/manager.js';

export interface EngineDeps {
  db: ConduitDatabase;
  events: EventBus;
  agents: AgentManager;
  sessions: SessionManager;
  providers: ProviderService;
  workspaceRoot: string;
  limits?: LimitConfig;
  workspaceInfo?: (sessionId: string) => Promise<{
    path: string;
    branch: string;
    status: string[];
    readOnly: boolean;
  }>;
  workspaceRootForSession?: (sessionId: string) => Promise<string>;
}

/** Single-agent execution engine: owns tool access, approvals, and the loop. */
export class EngineService {
  readonly tools: ToolRegistry;
  readonly executor: ToolExecutor;
  readonly approvals: ApprovalFlow;
  readonly lifecycle: RunLifecycle;
  readonly children: ChildRegistry;
  readonly scheduler: ChildScheduler;
  readonly cancelCascade = new CancelCascade();
  private readonly rulesBySession = new Map<string, PermissionRule[]>();
  private readonly connectionBySession = new Map<string, string>();
  private readonly depthBySession = new Map<string, number>();
  private readonly limits: LimitConfig;
  private readonly approvalRepo: ReturnType<typeof createApprovalsRepository>;

  constructor(private readonly deps: EngineDeps) {
    this.limits = deps.limits ?? DEFAULT_LIMITS;
    this.children = new ChildRegistry(deps.db);
    this.scheduler = new ChildScheduler(2);
    this.tools = new ToolRegistry();
    for (const tool of [...filesystemTools, ...terminalTools, ...gitTools, ...searchTools]) {
      this.tools.register(tool);
    }
    this.tools.register(
      createSpawnAgentTool({
        spawn: (input, sessionId) => this.spawnChild(input, sessionId ?? ''),
      }),
    );
    this.tools.register(
      createWaitAgentTool({
        wait: (sessionIds, timeoutMs) => this.waitForChildren(sessionIds, timeoutMs),
      }),
    );
    this.tools.register(
      createWorkspaceInfoTool({
        info: (sessionId) =>
          deps.workspaceInfo?.(sessionId) ??
          Promise.resolve({
            path: deps.workspaceRoot,
            branch: 'detached',
            status: [],
            readOnly: false,
          }),
      }),
    );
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
          sessionId: record.sessionId ?? '',
          toolName: record.toolName,
          input: record.inputHash,
          output: null,
          outcome: record.ok ? 'ok' : 'failed',
          durationMs: record.durationMs,
          createdAt: now,
          updatedAt: now,
        });
      },
      checkAccess: (toolName, input, context) =>
        this.checkAccess(toolName, input, context.sessionId ?? ''),
    });
  }

  private async checkAccess(
    toolName: string,
    input: unknown,
    sessionId: string,
  ): Promise<{ allowed: boolean; reason?: string }> {
    const decision = evaluatePermission(this.rulesBySession.get(sessionId) ?? [], {
      tool: toolName,
      resource: JSON.stringify(input ?? {}),
    });
    if (decision.effect === 'deny')
      return { allowed: false, reason: `permission denied for ${toolName}` };
    if (decision.effect === 'allow') return { allowed: true };
    const resolution = await this.approvals.request({
      sessionId,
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
    depth?: number;
  }): Promise<LoopResult & { sessionId: string }> {
    const agent = await this.deps.agents.get(input.agentId);
    const config = resolveAgentConfig(agent);
    const sessionId =
      input.sessionId ?? (await this.deps.sessions.create({ agentId: agent.id })).id;
    this.rulesBySession.set(sessionId, config.permissions);
    this.connectionBySession.set(sessionId, agent.providerConnectionId);
    this.depthBySession.set(sessionId, input.depth ?? 0);
    const workspaceRoot =
      this.deps.workspaceRootForSession === undefined
        ? this.deps.workspaceRoot
        : await this.deps.workspaceRootForSession(sessionId);
    const taskId =
      input.taskId ??
      `task_auto_${createHash('sha256').update(sessionId).digest('hex').slice(0, 16)}`;
    const tasks = createTasksRepository(this.deps.db);
    if ((await tasks.findById(taskId)) === undefined) {
      await tasks.create({
        id: taskId,
        objective: input.prompt,
        agentId: agent.id,
        teamId: null,
        state: 'assigned',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    const result = await runAgentLoop(
      {
        sessionId,
        taskId,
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
            sessionId,
            workspaceRoot,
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

  /** Spawn a fresh-context child with its own provider/model/prompt (M4-LA-T1). */
  private async spawnChild(
    input: SpawnAgentToolInput,
    parentSessionId: string,
  ): Promise<{
    childSessionId: string;
    status: 'running' | 'completed';
    result?: unknown;
    error?: string;
  }> {
    const depth = (this.depthBySession.get(parentSessionId) ?? 0) + 1;
    assertDepth(depth, this.limits);
    assertBudget(0, 0, this.limits);
    const childAgent = await this.deps.agents.create({
      name: input.name,
      description: '',
      prompt: input.systemPrompt,
      providerConnectionId: (input.providerConnectionId ??
        this.connectionBySession.get(parentSessionId) ??
        '') as never,
      model: input.model ?? { providerType: 'inherited', modelId: 'default' },
      tools: input.tools ?? [],
      permissions: input.permissions ?? [],
    });
    const childSession = await this.deps.sessions.create({ agentId: childAgent.id });
    const link = await this.children.link({
      parentSessionId,
      childSessionId: childSession.id,
      runId: `child_run_${createHash('sha256').update(childSession.id).digest('hex').slice(0, 16)}`,
      depth,
    });
    this.cancelCascade.register(parentSessionId, childSession.id);
    this.deps.events.publish('child.spawned', {
      parentSessionId,
      childSessionId: childSession.id,
      depth,
    });

    const execution = this.scheduler.run(childSession.id, async () => {
      const result = await this.execute({
        agentId: childAgent.id,
        sessionId: childSession.id,
        prompt: input.prompt,
        depth,
      });
      const terminal =
        result.state === 'COMPLETED'
          ? 'completed'
          : result.state === 'CANCELLED'
            ? 'cancelled'
            : 'failed';
      await this.children.finish(link.id, terminal, result.text);
      if (terminal === 'completed') {
        this.deps.events.publish('child.completed', {
          childSessionId: childSession.id,
          result: result.text,
        });
      } else {
        this.deps.events.publish('child.failed', {
          childSessionId: childSession.id,
          error: new ConduitError('domain', result.failureReason ?? 'child failed').toJSON(),
        });
      }
      return result;
    });

    if (input.background) return { childSessionId: childSession.id, status: 'running' };
    const result = await execution;
    return {
      childSessionId: childSession.id,
      status: 'completed',
      result: result.text,
      ...(result.failureReason !== undefined ? { error: result.failureReason } : {}),
    };
  }

  /** Structured child results, including partial/failed outcomes (M4-LA-T2). */
  private async waitForChildren(sessionIds: string[], timeoutMs: number): Promise<ChildResult[]> {
    const deadline = Date.now() + timeoutMs;
    const results: ChildResult[] = [];
    for (const sessionId of sessionIds) {
      let link = await this.children.byChild(sessionId);
      while (link !== undefined && link.status === 'running' && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        link = await this.children.byChild(sessionId);
      }
      results.push({
        childSessionId: sessionId,
        status: link?.status ?? 'failed',
        finalResult: link?.result ?? '',
        artifacts: [],
        ...(link?.error !== undefined ? { error: link.error } : {}),
      });
    }
    return results;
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
