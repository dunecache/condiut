import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import { filterCommands, type Command } from './palette.js';

export function CommandPalette({
  commands,
  onClose,
}: {
  commands: Command[];
  onClose(): void;
}): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const results = filterCommands(commands, query);
  useInput((input, key) => {
    if (key.escape) {
      onClose();
      return;
    }
    if (key.backspace || key.delete) {
      setQuery(query.slice(0, -1));
      return;
    }
    if (key.downArrow) {
      setSelected((index) => Math.min(index + 1, results.length - 1));
      return;
    }
    if (key.upArrow) {
      setSelected((index) => Math.max(index - 1, 0));
      return;
    }
    if (key.return) {
      results[selected]?.run();
      onClose();
      return;
    }
    if (input.length === 1 && !key.ctrl) setQuery(query + input);
  });
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="cyan">
      <Text>{`> ${query}`}</Text>
      {results.slice(0, 8).map((command, index) => (
        <Text key={command.id} color={index === selected ? 'cyan' : undefined}>
          {`${index === selected ? '>' : ' '} ${command.label}`}
        </Text>
      ))}
    </Box>
  );
}
