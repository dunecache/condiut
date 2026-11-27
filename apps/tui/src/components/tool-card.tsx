import type * as React from 'react';
import { Box, Text } from 'ink';
import type { ChatRow } from '../store/state.js';
import { glyphSet, theme } from '../theme/tokens.js';
import { stripControl, truncatePath } from '../render/text.js';

const MAX_LINES = 8;

function targetOf(row: ChatRow, width: number): string {
  const raw = stripControl(row.args ?? '');
  try {
    const input = JSON.parse(raw) as Record<string, unknown>;
    const path = input['path'] ?? input['file'] ?? input['pattern'];
    if (typeof path === 'string') return truncatePath(path, width);
    const argv = input['argv'] ?? input['command'];
    if (Array.isArray(argv)) return truncatePath(argv.join(' '), width);
    if (typeof argv === 'string') return truncatePath(argv, width);
  } catch {
    // Streaming arguments may be partial JSON until toolcall.end arrives.
  }
  return truncatePath(raw.replace(/^\{|\}$/g, ''), width);
}

function preview(row: ChatRow): string[] {
  const text = row.output ?? row.diff ?? '';
  if (text.length === 0) return [];
  const lines = text.split('\n');
  const shown = lines.length > MAX_LINES ? lines.slice(0, MAX_LINES) : lines;
  const more = lines.length - shown.length;
  return more > 0 ? [...shown, `… ${more} more lines · enter to open`] : shown;
}

/** One line per tool call; failures expand in place and never move to a separate error screen. */
export function ToolCard({
  row,
  expanded,
  ascii = false,
  width = 80,
}: {
  row: ChatRow;
  expanded: boolean;
  ascii?: boolean;
  width?: number;
}): React.JSX.Element {
  const glyphs = glyphSet(ascii);
  const status = row.status ?? 'pending';
  const running = status === 'running';
  const failed = status === 'failed' || status === 'denied';
  const cancelled = status === 'cancelled';
  const showExpanded = expanded || failed;
  const elapsed =
    row.durationMs !== undefined
      ? `${row.durationMs}ms`
      : running && row.startedAt !== undefined
        ? `${Math.max(1, Math.floor((Date.now() - row.startedAt) / 1000))}s`
        : '';
  const color = failed
    ? theme.error
    : cancelled || status === 'pending'
      ? theme.muted
      : status === 'ok'
        ? theme.accent
        : theme.warn;
  const mark = running
    ? glyphs.spinner[0]
    : status === 'ok'
      ? glyphs.success
      : failed
        ? glyphs.failure
        : cancelled
          ? glyphs.cancelled
          : glyphs.pending;
  const caret = showExpanded ? glyphs.expanded : glyphs.collapsed;

  return (
    <Box flexDirection="column">
      <Text>
        <Text color={theme.muted}>{`${caret} `}</Text>
        <Text color={color}>{mark}</Text>
        <Text>{` ${row.tool ?? 'tool'}  `}</Text>
        <Text color={theme.muted}>{targetOf(row, Math.max(24, width - 40))}</Text>
        {status === 'denied' ? <Text color={theme.error}>{`  denied`}</Text> : null}
        {status === 'pending' ? <Text color={theme.muted}>{`  pending`}</Text> : null}
        {elapsed !== '' ? <Text color={theme.muted}>{`  ${elapsed}`}</Text> : null}
      </Text>
      {showExpanded ? (
        <Box flexDirection="column" paddingLeft={2}>
          {preview(row).map((line, index) => (
            <Text
              key={index}
              color={failed && index === preview(row).length - 1 ? theme.error : theme.muted}
            >
              {line}
            </Text>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}
