import { readdir } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';
import { fsSearchTool } from '../filesystem/tools.js';

const globInput = z.object({ path: z.string().default('.'), glob: z.string().default('*') });

/** code.grep is the search-suite name for the filesystem content search implementation. */
export const codeGrepTool: typeof fsSearchTool = {
  ...fsSearchTool,
  name: 'code.grep',
  description: 'Grep file contents under a workspace path.',
  execute: (input, context) => fsSearchTool.execute(input, context),
};

export const codeGlobsTool: ToolDefinition<z.infer<typeof globInput>, { paths: string[] }> = {
  name: 'code.globs',
  description: 'List workspace paths matching a simple glob.',
  inputSchema: globInput,
  async execute(input, context) {
    const root = resolve(context.workspaceRoot, input.path);
    const suffix = input.glob.replace(/^\*\//, '').replace(/\*/g, '');
    const paths: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name === '.git' || entry.name === 'node_modules') continue;
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) await walk(full);
        else if (entry.name.includes(suffix)) paths.push(relative(context.workspaceRoot, full));
        if (paths.length >= 200) return;
      }
    };
    await walk(root);
    return { paths };
  },
};

export const searchTools = [codeGrepTool, codeGlobsTool];
