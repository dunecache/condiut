import { createInterface } from 'node:readline';

const respond = (id, result) =>
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  try {
    const message = JSON.parse(line);
    if (message.method === 'initialize') respond(message.id, { protocolVersion: '2024-11-05' });
    else if (message.method === 'tools/list') {
      respond(message.id, {
        tools: [
          {
            name: 'echo',
            description: 'Echoes text',
            inputSchema: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                nested: { type: 'object', properties: { n: { type: 'number' } } },
              },
              required: ['text'],
            },
          },
        ],
      });
    } else if (message.method === 'tools/call') {
      const text = message.params?.arguments?.text ?? '';
      if (text === 'hang') {
        setTimeout(() => respond(message.id, { content: 'late' }), 4000);
      } else {
        respond(message.id, { content: text });
      }
    }
  } catch {
    // ignore malformed lines
  }
});
