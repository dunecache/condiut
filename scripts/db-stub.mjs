const command = process.argv[2] ?? 'db';
console.log(
  `[conduit] ${command}: no-op stub — the first schema lands in M1 ` +
    '(packages/persistence/src/schema).',
);
