# Authoring custom tools (M6)

Project-level tools live in the project root and are discovered at session start:

- `conduit.tools.ts` / `conduit.tools.js` / `conduit.tools.mjs`, or
- any `tools/*.{ts,js,mjs}` file.

Each module exports a default array (or a named `tools` array) of tool definitions with:

- `name` — unique, namespaced (`mytool.action` is recommended),
- `description`,
- `inputSchema` — any Zod-like schema exposing `safeParse(value)`,
- `execute(input, context) -> unknown` — may be async.

```ts
import { z } from 'zod';

export default [{
  name: 'mytool.greet',
  description: 'Greets a name',
  inputSchema: z.object({ name: z.string() }),
  execute: async ({ name }, context) => ({ greeting: `hello ${name}` }),
}];
```

Loading is best-effort: a malformed module or definition is skipped and reported via a
`tool.call.failed` event, never fatal to the session. Enable tools per agent with the agent's
`tools` list; namespaced custom/MCP tool names are accepted by definition validation.
Use `api.services.tools.loadCustom(agentId?)` to reload and inspect `{ loaded, errors }`.
