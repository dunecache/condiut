import type { ConduitEventEnvelope } from '@conduit/api';
import { stripControl } from '../render/text.js';
import { runBadge, type RunBadge } from './run-status.js';

export const SCREENS = ['chat', 'sessions', 'tasks', 'workspaces', 'settings'] as const;
export type ScreenId = (typeof SCREENS)[number];
export type RailMode = 'session' | 'workspace' | 'activity';
export type Overlay = 'palette' | 'model' | 'session' | 'diff' | 'help' | 'rail' | null;

export interface ChatRow {
  id: string;
  sequence: number;
  kind: 'user' | 'assistant' | 'tool' | 'approval' | 'error' | 'child';
  text: string;
  tool?: string;
  args?: string;
  status?: string;
  durationMs?: number;
  startedAt?: number;
  output?: string;
  diff?: string;
  streaming?: boolean;
}

export interface ApprovalView {
  id: string;
  tool: string;
  input: string;
  rule: string;
  runId: string;
  status: 'pending' | 'approved' | 'denied';
  scope: string;
  expiresAt?: number;
}

export interface ChildView {
  id: string;
  parentId: string;
  agentId?: string;
  state: string;
  depth: number;
}

export interface Settings {
  theme: 'dark' | 'light';
  budgetWarning: number;
  ascii: boolean;
}

export interface TuiState {
  screen: ScreenId;
  railMode: RailMode;
  railVisible: boolean;
  overlay: Overlay;
  rows: ChatRow[];
  approvals: ApprovalView[];
  children: ChildView[];
  runState: string;
  focusedSessionId?: string;
  focusedChildId?: string;
  toasts: Array<{ id: string; message: string }>;
  usage: { requests: number; inputTokens: number; outputTokens: number; costMicros: number };
  settings: Settings;
  data: Record<string, unknown[]>;
  /** Selection and scroll position survive screen switches, per the shared list pattern. */
  selection: Record<string, number>;
  filters: Record<string, string>;
  /** Palette ordering: recently used commands first. */
  recentCommands: string[];
  taskSubTab: 'tasks' | 'runs' | 'teams' | 'approvals';
  settingsSubTab: 'connections' | 'agents' | 'tools' | 'skills' | 'usage';
  prompt: string;
  promptFocus: boolean;
  /** Single source of truth for where keys go: composer, transcript or the approval card. */
  focusArea: 'composer' | 'transcript' | 'approval';
  /** Messages entered while a run is active — kept separately so the draft is never lost. */
  queued: string[];
  /** Sent prompts, newest first, browsed only at the draft's first/last line. */
  history: string[];
  historyIndex?: number;
  /** Timestamp of the last composer keystroke; drives the approval typing guard. */
  lastTypingAt: number;
  /** Follow mode pins the scroll view to the newest row; scrolling up unpins it. */
  follow: boolean;
  /** Row count when follow was released, used for the "N new lines" hint. */
  followAnchor: number;
  scrollOffset: number;
  viewport: { width: number; height: number };
  focusedApprovalId?: string;
  selectedAgentId?: string;
  selectedConnectionId?: string;
  modelId?: string;
  diffText?: string;
  lastSequence: number;
}

const MAX_ROWS = 300;

export function initialState(
  settings: Settings = { theme: 'dark', budgetWarning: 0, ascii: false },
): TuiState {
  return {
    screen: 'chat',
    railMode: 'session',
    railVisible: true,
    overlay: null,
    rows: [],
    approvals: [],
    children: [],
    runState: 'idle',
    toasts: [],
    usage: { requests: 0, inputTokens: 0, outputTokens: 0, costMicros: 0 },
    settings,
    data: {},
    selection: {},
    filters: {},
    recentCommands: [],
    taskSubTab: 'tasks',
    settingsSubTab: 'connections',
    prompt: '',
    promptFocus: false,
    focusArea: 'composer',
    queued: [],
    history: [],
    lastTypingAt: 0,
    follow: true,
    followAnchor: 0,
    scrollOffset: 0,
    viewport: { width: 100, height: 24 },
    lastSequence: 0,
  };
}

function payload<T>(event: ConduitEventEnvelope): Partial<T> {
  return typeof event.payload === 'object' && event.payload !== null
    ? (event.payload as Partial<T>)
    : {};
}

const seq = (event: ConduitEventEnvelope): number => event.sequence ?? 0;
const idOf = (event: ConduitEventEnvelope, fallback: string): string =>
  event.id ?? `${event.type}-${event.timestamp}-${fallback}`;

/** Untrusted text is made inert at the projection boundary, before any component sees it. */
function cleanRow(row: ChatRow): ChatRow {
  return {
    ...row,
    text: stripControl(row.text ?? ''),
    ...(row.tool === undefined ? {} : { tool: stripControl(row.tool) }),
    ...(row.args === undefined ? {} : { args: stripControl(row.args) }),
    ...(row.status === undefined ? {} : { status: stripControl(row.status) }),
    ...(row.output === undefined ? {} : { output: stripControl(row.output) }),
    ...(row.diff === undefined ? {} : { diff: stripControl(row.diff) }),
  };
}

function appendRow(state: TuiState, row: ChatRow): TuiState {
  const rows = [...state.rows, cleanRow(row)];
  return { ...state, rows: rows.length > MAX_ROWS ? rows.slice(-MAX_ROWS) : rows };
}

function updateRow(state: TuiState, id: string, patch: Partial<ChatRow>): TuiState {
  return {
    ...state,
    rows: state.rows.map((row) => (row.id === id ? cleanRow({ ...row, ...patch }) : row)),
  };
}

/** Pure event projection. Idempotency/ordering are enforced by the store before this runs. */
export function projectEvent(state: TuiState, event: ConduitEventEnvelope): TuiState {
  const next = { ...state, lastSequence: Math.max(state.lastSequence, seq(event)) };
  switch (event.type) {
    case 'stream.text.delta': {
      const text = payload<{ text: string }>(event).text ?? '';
      const last = next.rows[next.rows.length - 1];
      if (last?.kind === 'assistant' && last.streaming) {
        return updateRow(next, last.id, { text: last.text + text });
      }
      return appendRow(next, {
        id: idOf(event, String(next.rows.length)),
        sequence: seq(event),
        kind: 'assistant',
        text,
        streaming: true,
      });
    }
    case 'stream.toolcall.delta': {
      const data = payload<{ id: string; name?: string; argumentsDelta?: string }>(event);
      const rowId = `tool-${data.id ?? 'unknown'}`;
      const existing = next.rows.find((row) => row.id === rowId);
      if (existing !== undefined) {
        return updateRow(next, rowId, {
          args: (existing.args ?? '') + (data.argumentsDelta ?? ''),
          tool: data.name ?? existing.tool,
        });
      }
      return appendRow(next, {
        id: rowId,
        sequence: seq(event),
        kind: 'tool',
        text: '',
        tool: data.name ?? 'tool',
        args: data.argumentsDelta ?? '',
        status: 'running',
        startedAt: Date.now(),
      });
    }
    case 'stream.toolcall.end': {
      const call = payload<{ toolCall: { id: string; name: string; input: unknown } }>(
        event,
      ).toolCall;
      if (call === undefined) return next;
      const rowId = `tool-${call.id}`;
      const patch: Partial<ChatRow> = {
        tool: call.name,
        args: JSON.stringify(call.input),
        status: 'running',
        startedAt: Date.now(),
      };
      return next.rows.some((row) => row.id === rowId)
        ? updateRow(next, rowId, patch)
        : appendRow(next, { id: rowId, sequence: seq(event), kind: 'tool', ...patch } as ChatRow);
    }
    case 'tool.call.completed':
    case 'tool.call.failed': {
      const data = payload<{
        tool?: string;
        ok?: boolean;
        output?: string;
        error?: { message?: string };
      }>(event);
      const candidate = [...next.rows]
        .reverse()
        .find((row) => row.kind === 'tool' && row.tool === data.tool && row.status === 'running');
      if (candidate === undefined) return next;
      const ok = event.type === 'tool.call.completed' ? data.ok !== false : false;
      return updateRow(next, candidate.id, {
        status: ok ? 'ok' : 'failed',
        output: data.output ?? data.error?.message ?? '',
        durationMs: candidate.durationMs ?? 0,
        streaming: false,
      });
    }
    case 'permission.request.raised': {
      const data = payload<{
        requestId: string;
        tool: string;
        inputHash: string;
        rule: string;
        runId: string;
        timeoutMs?: number;
        scope?: string;
      }>(event);
      const requestId = data.requestId;
      if (requestId === undefined) return next;
      return {
        ...appendRow(next, {
          id: `approval-${requestId}`,
          sequence: seq(event),
          kind: 'approval',
          tool: data.tool ?? 'tool',
          text: data.inputHash ?? '',
          status: 'pending',
        }),
        approvals: [
          ...next.approvals,
          {
            id: stripControl(requestId),
            tool: stripControl(data.tool ?? 'tool'),
            input: stripControl(data.inputHash ?? ''),
            rule: stripControl(data.rule ?? 'ask'),
            scope: stripControl(data.scope ?? 'once'),
            runId: data.runId ?? '',
            status: 'pending',
            ...(data.timeoutMs !== undefined ? { expiresAt: Date.now() + data.timeoutMs } : {}),
          },
        ],
      };
    }
    case 'permission.request.resolved': {
      const data = payload<{ requestId: string; decision: 'approved' | 'denied' }>(event);
      const status = data.decision === 'approved' ? 'approved' : 'denied';
      return {
        ...updateRow(next, `approval-${data.requestId ?? ''}`, { status }),
        approvals: next.approvals.map((approval) =>
          approval.id === data.requestId ? { ...approval, status } : approval,
        ),
      };
    }
    case 'run.state.changed':
      return { ...next, runState: payload<{ state: string }>(event).state ?? next.runState };
    case 'child.spawned': {
      const data = payload<{ childSessionId: string; parentSessionId: string; depth: number }>(
        event,
      );
      if (data.childSessionId === undefined) return next;
      return {
        ...appendRow(next, {
          id: `child-${data.childSessionId}`,
          sequence: seq(event),
          kind: 'child',
          text: `child.spawn · depth ${data.depth ?? 0}`,
          status: 'running',
        }),
        children: [
          ...next.children,
          {
            id: data.childSessionId,
            parentId: data.parentSessionId ?? '',
            state: 'running',
            depth: data.depth ?? 0,
          },
        ],
      };
    }
    case 'child.completed':
    case 'child.failed': {
      const data = payload<{
        childSessionId: string;
        result?: string;
        error?: { message?: string };
      }>(event);
      const state = event.type === 'child.completed' ? 'done' : 'failed';
      return {
        ...updateRow(next, `child-${data.childSessionId ?? ''}`, { status: state }),
        children: next.children.map((child) =>
          child.id === data.childSessionId ? { ...child, state } : child,
        ),
      };
    }
    case 'stream.error':
    case 'error': {
      const data = payload<{ error?: { message?: string }; message?: string; runId?: string }>(
        event,
      );
      return appendRow(next, {
        id: idOf(event, `err-${next.rows.length}`),
        sequence: seq(event),
        kind: 'error',
        text: data.error?.message ?? data.message ?? 'unknown error',
      });
    }
    case 'usage': {
      const usage = payload<{ usage?: { inputTokens: number; outputTokens: number } }>(event).usage;
      if (usage === undefined) return next;
      return {
        ...next,
        usage: {
          ...next.usage,
          requests: next.usage.requests + 1,
          inputTokens: next.usage.inputTokens + usage.inputTokens,
          outputTokens: next.usage.outputTokens + usage.outputTokens,
        },
      };
    }
    default:
      return next;
  }
}

export function statusLine(state: TuiState): RunBadge {
  return runBadge(state.runState, state.settings.ascii);
}
