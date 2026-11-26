import type { ConduitEventEnvelope } from '@conduit/api';

export const SCREENS = [
  'workspace',
  'agents',
  'teams',
  'tasks',
  'providers',
  'tools',
  'skills',
  'workspaces',
  'settings',
] as const;
export type ScreenId = (typeof SCREENS)[number];

export interface ChatMessage {
  id: string;
  role: string;
  content: string;
  streaming?: boolean;
}

export interface ToolCard {
  id: string;
  tool: string;
  input: string;
  output: string;
  durationMs: number;
  ok: boolean;
}

export interface ApprovalView {
  id: string;
  tool: string;
  scope: string;
  status: 'pending' | 'approved' | 'denied';
}

export interface Toast {
  id: string;
  message: string;
  kind: 'error' | 'info';
}

export interface Settings {
  theme: 'dark' | 'light';
  budgetWarning: number;
}

export interface TuiState {
  screen: ScreenId;
  messages: ChatMessage[];
  tools: ToolCard[];
  approvals: ApprovalView[];
  runState: string;
  toasts: Toast[];
  promptFocus: boolean;
  prompt: string;
  selectedAgentId?: string;
  usage: { requests: number; inputTokens: number; outputTokens: number; costMicros: number };
  settings: Settings;
  data: Record<string, unknown[]>;
}

export function initialState(settings: Settings = { theme: 'dark', budgetWarning: 0 }): TuiState {
  return {
    screen: 'workspace',
    messages: [],
    tools: [],
    approvals: [],
    runState: 'idle',
    toasts: [],
    promptFocus: false,
    prompt: '',
    usage: { requests: 0, inputTokens: 0, outputTokens: 0, costMicros: 0 },
    settings,
    data: {},
  };
}

function payload<T>(event: ConduitEventEnvelope): Partial<T> {
  return typeof event.payload === 'object' && event.payload !== null
    ? (event.payload as Partial<T>)
    : {};
}

/** Pure event projection. Duplicate event objects are ignored by the store's WeakSet. */
export function projectEvent(state: TuiState, event: ConduitEventEnvelope): TuiState {
  switch (event.type) {
    case 'stream.text.delta': {
      const delta = payload<{ text: string }>(event).text ?? '';
      const last = state.messages[state.messages.length - 1];
      if (last?.role === 'assistant' && last.streaming) {
        return {
          ...state,
          messages: [...state.messages.slice(0, -1), { ...last, content: last.content + delta }],
        };
      }
      return {
        ...state,
        messages: [
          ...state.messages,
          { id: event.timestamp, role: 'assistant', content: delta, streaming: true },
        ],
      };
    }
    case 'stream.toolcall.end': {
      const call = payload<{ toolCall: { id: string; name: string; input: unknown } }>(
        event,
      ).toolCall;
      if (call === undefined) return state;
      return {
        ...state,
        tools: [
          ...state.tools,
          {
            id: call.id,
            tool: call.name,
            input: JSON.stringify(call.input),
            output: '',
            durationMs: 0,
            ok: true,
          },
        ],
      };
    }
    case 'tool.call.completed': {
      const data = payload<{ tool: string; ok: boolean; output?: string }>(event);
      const card = [...state.tools].reverse().find((item) => item.tool === data.tool);
      if (card === undefined) return state;
      const output = typeof data.output === 'string' ? data.output : JSON.stringify(data);
      return {
        ...state,
        tools: state.tools.map((item) =>
          item.id === card.id ? { ...item, ok: data.ok ?? true, output } : item,
        ),
      };
    }
    case 'permission.request.raised': {
      const data = payload<{ requestId: string; tool: string }>(event);
      if (data.requestId === undefined) return state;
      return {
        ...state,
        approvals: [
          ...state.approvals,
          {
            id: data.requestId,
            tool: data.tool ?? 'tool',
            scope: 'once',
            status: 'pending',
          },
        ],
      };
    }
    case 'permission.request.resolved': {
      const data = payload<{ requestId: string; decision: 'approved' | 'denied' }>(event);
      return {
        ...state,
        approvals: state.approvals.map((item) =>
          item.id === data.requestId
            ? { ...item, status: data.decision === 'approved' ? 'approved' : 'denied' }
            : item,
        ),
      };
    }
    case 'run.state.changed':
      return { ...state, runState: payload<{ state: string }>(event).state ?? state.runState };
    case 'stream.error':
    case 'tool.call.failed':
    case 'error': {
      const message = payload<{ error?: { message?: string }; message?: string }>(event);
      const text = message.error?.message ?? message.message ?? 'unknown error';
      return {
        ...state,
        toasts: [...state.toasts, { id: event.timestamp, message: text, kind: 'error' }],
      };
    }
    case 'usage': {
      const usage = payload<{ usage?: { inputTokens: number; outputTokens: number } }>(event).usage;
      if (usage === undefined) return state;
      return {
        ...state,
        usage: {
          ...state.usage,
          requests: state.usage.requests + 1,
          inputTokens: state.usage.inputTokens + usage.inputTokens,
          outputTokens: state.usage.outputTokens + usage.outputTokens,
        },
      };
    }
    default:
      return state;
  }
}
