import { describe, expect, it } from 'vitest';
import { createId } from '../ids.js';
import {
  agentSchema,
  artifactSchema,
  messageSchema,
  projectSchema,
  providerConnectionSchema,
  runSchema,
  sessionSchema,
  spawnAgentInputSchema,
  taskSchema,
  teamMemberSchema,
  teamSchema,
  workspaceSchema,
} from './entities.js';

const now = '2026-01-01T00:00:00.000Z';
const stamps = { createdAt: now, updatedAt: now };

describe('domain schemas', () => {
  it('round-trips a valid fixture for every aggregate', () => {
    const agentId = createId('agent');
    const sessionId = createId('session');
    const taskId = createId('task');
    const teamId = createId('team');
    const projectId = createId('proj');

    const fixtures = [
      [
        agentSchema,
        {
          id: agentId,
          name: 'writer',
          description: '',
          prompt: 'write',
          providerConnectionId: createId('conn'),
          model: { providerType: 'openai', modelId: 'gpt-5' },
          tools: [],
          permissions: [],
          status: 'active',
          ...stamps,
        },
      ],
      [sessionSchema, { id: sessionId, agentId, state: 'idle', ...stamps }],
      [
        messageSchema,
        { id: createId('msg'), sessionId, role: 'user', content: 'hi', metadata: {}, ...stamps },
      ],
      [taskSchema, { id: taskId, objective: 'build', agentId, state: 'pending', ...stamps }],
      [runSchema, { id: createId('run'), taskId, sessionId, state: 'CREATED', ...stamps }],
      [teamSchema, { id: teamId, name: 'crew', managerAgentId: agentId, ...stamps }],
      [teamMemberSchema, { teamId, agentId, role: 'member', ...stamps }],
      [
        workspaceSchema,
        { id: createId('ws'), projectId, path: '/repo', branch: 'main', ...stamps },
      ],
      [
        projectSchema,
        { id: projectId, name: 'repo', path: '/repo', defaultBranch: 'main', ...stamps },
      ],
      [
        providerConnectionSchema,
        {
          id: createId('conn'),
          providerDefinitionId: createId('prov'),
          name: 'default',
          baseUrl: 'https://api.example.com/v1',
          credentialRef: 'cred_1',
          modelIds: ['gpt-5'],
          isDefault: true,
          requestConfig: {},
          config: {},
          status: 'active',
          ...stamps,
        },
      ],
      [
        artifactSchema,
        {
          id: createId('art'),
          sha256: 'a'.repeat(64),
          path: 'ab/blob',
          size: 3,
          mime: 'text/plain',
          ...stamps,
        },
      ],
      [spawnAgentInputSchema, { prompt: 'do work', inheritContext: false }],
    ] as const;

    for (const [schema, fixture] of fixtures) {
      expect(schema.parse(fixture)).toEqual(fixture);
    }
  });

  it('rejects invalid fixtures', () => {
    expect(agentSchema.safeParse({ id: 'wrong', prompt: 'x' }).success).toBe(false);
    expect(
      taskSchema.safeParse({ id: createId('task'), objective: '', state: 'bogus' }).success,
    ).toBe(false);
    expect(
      sessionSchema.safeParse({ id: createId('sess'), agentId: 'wrong', state: 'idle', ...stamps })
        .success,
    ).toBe(false);
  });
});
