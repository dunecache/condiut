# Bridging MCP servers (M6)

Conduit uses a minimal stdio MCP client (tools only — resources and prompts are out of scope for
the MVP). Start a server through the API:

```ts
await api.services.mcp.start({
  name: 'fixture',
  command: process.execPath,
  args: ['/path/to/mcp-server.mjs'],
});
```

The client performs `initialize`, lists tools, converts each JSON Schema input (nested objects,
arrays, enums) into Zod, and registers it in the M3 tool registry as `<server>.<tool>`. Permission
rules apply to bridged tools exactly as to built-ins.

Lifecycle: `mcp.status.changed` events are emitted for `stopped | starting | running | failed`.
A crash or timeout surfaces a typed error to the calling tool while the session continues;
`enable`/`disable` control per-server availability, and restart restores availability. Slow or
broken servers never wedge the agent session (bounded request timeout).
