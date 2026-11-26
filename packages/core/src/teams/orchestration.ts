import { createId } from '@conduit/shared';
import { createTasksRepository, type ConduitDatabase } from '@conduit/persistence';
import type { EventBus } from '@conduit/runtime';
import { ChildScheduler } from '../orchestration/scheduler.js';
import { EngineService } from '../engine/service.js';
import { TeamManager } from './manager.js';

export interface SharedTaskContext {
  taskId: string;
  objective: string;
  constraints: string[];
  artifacts: string[];
}

export interface TeamRunResult {
  taskId: string;
  status: 'completed' | 'failed';
  results: Array<{ agentId: string; state: string; text: string }>;
}

/**
 * Manager-led orchestration: members communicate only through the orchestrator and the shared
 * task record — no peer-to-peer messaging (ADR-005).
 */
export class TeamOrchestration {
  private readonly tasks: ReturnType<typeof createTasksRepository>;
  private readonly contexts = new Map<string, SharedTaskContext>();

  constructor(
    db: ConduitDatabase,
    private readonly events: EventBus,
    private readonly teams: TeamManager,
    private readonly engine: EngineService,
    private readonly scheduler: ChildScheduler,
  ) {
    this.tasks = createTasksRepository(db);
  }

  context(taskId: string): SharedTaskContext | undefined {
    return this.contexts.get(taskId);
  }

  async run(
    teamId: string,
    objective: string,
    constraints: string[] = [],
    sessionsByAgent: ReadonlyMap<string, string> = new Map(),
  ): Promise<TeamRunResult> {
    const team = await this.teams.get(teamId);
    const members = await this.teams.membersOf(teamId);
    const now = new Date().toISOString();
    const taskId = createId('task');
    await this.tasks.create({
      id: taskId,
      objective,
      agentId: team.managerAgentId,
      teamId,
      state: 'assigned',
      createdAt: now,
      updatedAt: now,
    });
    this.events.publish('task.state.changed', { taskId, state: 'assigned' });
    const context: SharedTaskContext = { taskId, objective, constraints, artifacts: [] };
    this.contexts.set(taskId, context);

    const outcomes = await Promise.all(
      members.map((member) =>
        this.scheduler.run(member.agentId, async () => {
          await this.tasks.update(taskId, { state: 'running' });
          this.events.publish('task.state.changed', { taskId, state: 'running' });
          const prompt = `${objective}\nShared task context: ${JSON.stringify(context)}`;
          const result = await this.engine.execute({
            agentId: member.agentId,
            taskId,
            prompt,
            sessionId: sessionsByAgent.get(member.agentId),
          });
          this.events.publish('task.message.posted', {
            taskId,
            fromAgentId: member.agentId,
            toAgentId: team.managerAgentId,
            message: result.text,
          });
          context.artifacts.push(`result:${member.agentId}`);
          return { agentId: member.agentId, state: result.state, text: result.text };
        }),
      ),
    );

    const failed = outcomes.some((outcome) => outcome.state !== 'COMPLETED');
    const status = failed ? 'failed' : 'completed';
    await this.tasks.update(taskId, { state: status });
    this.events.publish('task.state.changed', { taskId, state: status });
    return { taskId, status, results: outcomes };
  }
}
