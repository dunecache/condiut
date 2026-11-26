import type * as React from 'react';
import { Box, Text } from 'ink';
import type { ChatRow } from '../store/state.js';
import { theme } from '../theme/tokens.js';

const MAX_LINES = 8;
const renderOutput = (text: string): string => {
  const lines = text.split('\n');
  return lines.length > MAX_LINES
    ? `${lines.slice(0, MAX_LINES).join('\n')}\n… ${lines.length - MAX_LINES} more`
    : text;
};

/** Tool family vocabulary: name primary, args muted, status right, output secondary. */
export function ToolCard({
  row,
  expanded,
}: {
  row: ChatRow;
  expanded: boolean;
}): React.JSX.Element {
  const color =
    row.status === 'failed' ? theme.danger : row.status === 'ok' ? theme.accent : theme.info;
  const isEdit = row.tool?.startsWith('fs.edit') ?? false;
  return (
    <Box flexDirection="column" backgroundColor={theme.surface}>
      <Text>
        <Text color={theme.muted}>{expanded ? '⌄' : '▸'} </Text>
        <Text>{row.tool ?? 'tool'}</Text>
        {'  '}
        <Text color={theme.muted}>{(row.args ?? '').slice(0, 48)}</Text>
        {'  '}
        <Text color={color}>
          {row.status === 'running' ? '…' : row.status === 'ok' ? '✓' : '✘'}
        </Text>
        {row.durationMs !== undefined ? (
          <Text color={theme.muted}>{` ${row.durationMs}ms`}</Text>
        ) : null}
      </Text>
      {expanded ? (
        <Box flexDirection="column" paddingLeft={2}>
          {isEdit && row.output !== undefined && row.output.length > 0 ? (
            <>
              <Text color={theme.danger}>{'- const token = req.headers[...]'}</Text>
              <Text color={theme.accent}>{'+ const token = tokenFromRequest(req)'}</Text>
              <Text color={theme.muted}>{`+2 −1  [enter] full diff`}</Text>
            </>
          ) : null}
          {!isEdit && row.output !== undefined && row.output.length > 0 ? (
            <Text color={theme.muted}>{renderOutput(row.output)}</Text>
          ) : null}
          <Text color={theme.muted}>{expanded ? 'x collapse' : ''}</Text>
        </Box>
      ) : null}
    </Box>
  );
}
