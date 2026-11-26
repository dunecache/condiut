import {
  createId,
  NotFoundError,
  ValidationError,
  type Team,
  type TeamMember,
} from '@conduit/shared';
import {
  createAgentsRepository,
  createSessionsRepository,
  createTasksRepository,
  createTeamMembersRepository,
  createTeamsRepository,
  sessions as sessionsTable,
  tasks as tasksTable,
  teamMembers as teamMembersTable,
  type ConduitDatabase,
} from '@conduit/persistence';

export interface NewTeam {
  name: string;
  managerAgentId: string;
  memberAgentIds: string[];
}

export interface MemberStatus {
  agentId: string;
  sessionId?: string;
  taskState?: string;
}

/** Reusable team configuration — distinct from M4's ad-hoc spawned children. */
export class TeamManager {
  private readonly teams: ReturnType<typeof createTeamsRepository>;
  private readonly members: ReturnType<typeof createTeamMembersRepository>;
  private readonly agents: ReturnType<typeof createAgentsRepository>;
  private readonly sessions: ReturnType<typeof createSessionsRepository>;
  private readonly tasks: ReturnType<typeof createTasksRepository>;

  constructor(db: ConduitDatabase) {
    this.teams = createTeamsRepository(db);
    this.members = createTeamMembersRepository(db);
    this.agents = createAgentsRepository(db);
    this.sessions = createSessionsRepository(db);
    this.tasks = createTasksRepository(db);
  }

  async create(input: NewTeam): Promise<Team> {
    const ids = new Set(input.memberAgentIds);
    if (!ids.has(input.managerAgentId)) {
      throw new ValidationError('manager must be a member of the team', {
        details: { managerAgentId: input.managerAgentId },
      });
    }
    for (const id of ids) {
      if ((await this.agents.findById(id)) === undefined) {
        throw new ValidationError('unknown agent in team', { details: { agentId: id } });
      }
    }
    const now = new Date().toISOString();
    const team = await this.teams.create({
      id: createId('team'),
      name: input.name,
      managerAgentId: input.managerAgentId,
      createdAt: now,
      updatedAt: now,
    });
    for (const agentId of ids) {
      await this.members.create({
        teamId: team.id,
        agentId,
        role: agentId === input.managerAgentId ? 'manager' : 'member',
        createdAt: now,
        updatedAt: now,
      });
    }
    return team as Team;
  }

  async list(): Promise<Team[]> {
    return (await this.teams.list({ limit: 1000 })) as Team[];
  }

  async get(id: string): Promise<Team> {
    const team = await this.teams.findById(id);
    if (team === undefined) throw new NotFoundError('team not found', { details: { id } });
    return team as Team;
  }

  async membersOf(id: string): Promise<TeamMember[]> {
    return (await this.members.listBy(teamMembersTable.teamId, id, {
      limit: 1000,
    })) as TeamMember[];
  }

  /** Live status snapshot: per-member agent, most recent session, and task states. */
  async status(id: string): Promise<MemberStatus[]> {
    const members = await this.membersOf(id);
    const statuses: MemberStatus[] = [];
    for (const member of members) {
      const sessions = await this.sessions.listBy(sessionsTable.agentId, member.agentId, {
        limit: 1,
      });
      const tasks = await this.tasks.listBy(tasksTable.teamId, id, { limit: 1000 });
      const own = tasks.find((task) => task.agentId === member.agentId);
      statuses.push({
        agentId: member.agentId,
        ...(sessions[0] !== undefined ? { sessionId: sessions[0].id } : {}),
        ...(own !== undefined ? { taskState: own.state } : {}),
      });
    }
    return statuses;
  }
}
