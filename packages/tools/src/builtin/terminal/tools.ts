import { spawn } from 'node:child_process';
import { ToolError } from '@conduit/shared';
import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';

const inputSchema = z.object({
  argv: z.array(z.string().min(1)).min(1),
  timeoutMs: z.number().int().positive().max(120_000).default(30_000),
  maxOutputBytes: z.number().int().positive().max(1_000_000).default(20_000),
});

export interface ExecOutput {
  exitCode: number;
  output: string;
  truncated: boolean;
  killed: boolean;
}

const ALLOWED_ENV = ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR'];

/** Run a command in the workspace root with timeout, bounded output, and process-tree kill. */
export const termExecTool: ToolDefinition<z.infer<typeof inputSchema>, ExecOutput> = {
  name: 'term.exec',
  description: 'Execute an argv command in the workspace root (approval required).',
  inputSchema,
  async execute(input, context) {
    // The executor's access hook owns allow/ask/deny, including approval round-trips (LD-T2).
    const env = Object.fromEntries(
      ALLOWED_ENV.filter((key) => process.env[key] !== undefined).map((key) => [
        key,
        process.env[key] as string,
      ]),
    );
    return new Promise<ExecOutput>((resolve, reject) => {
      const child = spawn(input.argv[0] as string, input.argv.slice(1), {
        cwd: context.workspaceRoot,
        env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      let truncated = false;
      let killed = false;
      let finished = false;
      const append = (chunk: Buffer): void => {
        const room = input.maxOutputBytes - Buffer.byteLength(output);
        if (room <= 0) {
          truncated = true;
          return;
        }
        const slice = chunk.subarray(0, room);
        if (slice.length < chunk.length) truncated = true;
        output += slice.toString('utf8');
      };
      child.stdout.on('data', append);
      child.stderr.on('data', append);
      const timer = setTimeout(() => {
        killed = true;
        try {
          process.kill(-(child.pid as number), 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }, input.timeoutMs);
      const abort = (): void => {
        killed = true;
        try {
          process.kill(-(child.pid as number), 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      };
      context.signal?.addEventListener('abort', abort, { once: true });
      child.on('error', (error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(new ToolError(error.message));
      });
      child.on('close', (code) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        context.signal?.removeEventListener('abort', abort);
        resolve({ exitCode: killed ? 137 : (code ?? 1), output, truncated, killed });
      });
    });
  },
};

export const terminalTools = [termExecTool];
