import { useState } from 'react';
import type * as React from 'react';
import { Box, Text, useInput } from 'ink';
import { wrapCells } from '../render/text.js';
import { theme } from '../theme/tokens.js';

interface FileSection {
  name: string;
  lines: string[];
}

function parseDiff(text: string): FileSection[] {
  const files: FileSection[] = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      files.push({ name: line.split(' b/')[1] ?? line, lines: [] });
    } else if (files.length > 0) {
      files[files.length - 1]?.lines.push(line);
    } else {
      files.push({ name: 'output', lines: [line] });
    }
  }
  return files.length > 0 ? files : [{ name: 'empty', lines: [] }];
}

/** File list then hunks; n/p and [/] move, w toggles wrapping. Hunks stay copy-clean. */
export function DiffViewer({ text }: { text: string }): React.JSX.Element {
  const files = parseDiff(text);
  const [fileIndex, setFileIndex] = useState(0);
  const [hunkIndex, setHunkIndex] = useState(0);
  const [wrap, setWrap] = useState(false);
  const file = files[Math.min(fileIndex, files.length - 1)] as FileSection;
  const hunks = file.lines.reduce<number[]>((acc, line, index) => {
    if (line.startsWith('@@')) acc.push(index);
    return acc;
  }, []);
  const start = hunks[hunkIndex] ?? 0;
  const end = hunks[hunkIndex + 1] ?? file.lines.length;
  const body = file.lines.slice(start, end).slice(0, 200);

  useInput((input, key) => {
    if (key.return) return; // never approve from a pager
    if (input === 'n') setHunkIndex((index) => Math.min(index + 1, Math.max(0, hunks.length - 1)));
    if (input === 'p') setHunkIndex((index) => Math.max(index - 1, 0));
    if (input === ']') {
      setFileIndex((index) => Math.min(index + 1, files.length - 1));
      setHunkIndex(0);
    }
    if (input === '[') {
      setFileIndex((index) => Math.max(index - 1, 0));
      setHunkIndex(0);
    }
    if (input === 'w') setWrap((value) => !value);
  });

  return (
    <Box flexDirection="column" borderStyle="round" borderColor={theme.border} paddingX={1}>
      <Text bold>{`DIFF  ${file.name}`}</Text>
      <Text color={theme.muted}>
        {`file ${fileIndex + 1}/${files.length} · hunk ${hunks.length === 0 ? 0 : hunkIndex + 1}/${hunks.length} · n/p hunks · [/] files · w wrap · esc close`}
      </Text>
      {body.map((line, index) => {
        const color = line.startsWith('+')
          ? theme.add
          : line.startsWith('-')
            ? theme.del
            : theme.muted;
        const shown = wrap ? wrapCells(line, 76).join('\n') : line;
        return (
          <Text key={index} color={color}>
            {shown}
          </Text>
        );
      })}
    </Box>
  );
}
