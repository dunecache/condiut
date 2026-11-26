import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { relative } from 'node:path';
import { ToolError } from '@conduit/shared';
import { z } from 'zod';
import type { ToolDefinition } from '../../registry/definition.js';
import { resolveInside } from './paths.js';

const MAX_OUTPUT = 20_000;
const bound = (text: string) =>
  text.length > MAX_OUTPUT ? `${text.slice(0, MAX_OUTPUT)}\n[truncated]` : text;

const pathInput = z.object({ path: z.string().min(1) });
const readInput = pathInput;
const writeInput = pathInput.extend({ content: z.string() });
const editInput = pathInput.extend({ find: z.string().min(1), replace: z.string() });
const listInput = z.object({ path: z.string().default('.') });
const searchInput = z.object({
  path: z.string().default('.'),
  pattern: z.string().min(1),
  glob: z.string().optional(),
});

export const fsReadTool: ToolDefinition<
  z.infer<typeof readInput>,
  { content: string; path: string }
> = {
  name: 'fs.read',
  description: 'Read a UTF-8 file inside the workspace root.',
  inputSchema: readInput,
  async execute(input, context) {
    const absolute = resolveInside(context.workspaceRoot, input.path);
    return { path: input.path, content: bound(await readFile(absolute, 'utf8')) };
  },
};

export const fsWriteTool: ToolDefinition<
  z.infer<typeof writeInput>,
  { path: string; bytes: number }
> = {
  name: 'fs.write',
  description: 'Write a UTF-8 file inside the workspace root.',
  inputSchema: writeInput,
  async execute(input, context) {
    const absolute = resolveInside(context.workspaceRoot, input.path);
    await writeFile(absolute, input.content, 'utf8');
    return { path: input.path, bytes: Buffer.byteLength(input.content) };
  },
};

export const fsEditTool: ToolDefinition<
  z.infer<typeof editInput>,
  { path: string; diff: string; replacements: number }
> = {
  name: 'fs.edit',
  description: 'Search/replace in a file and return a machine-readable diff.',
  inputSchema: editInput,
  async execute(input, context) {
    const absolute = resolveInside(context.workspaceRoot, input.path);
    const before = await readFile(absolute, 'utf8');
    const replacements = before.split(input.find).length - 1;
    if (replacements === 0)
      throw new ToolError('find string not present', { details: { path: input.path } });
    const after = before.replaceAll(input.find, input.replace);
    await writeFile(absolute, after, 'utf8');
    return {
      path: input.path,
      replacements,
      diff: JSON.stringify({ path: input.path, before: bound(before), after: bound(after) }),
    };
  },
};

export const fsListTool: ToolDefinition<z.infer<typeof listInput>, { entries: string[] }> = {
  name: 'fs.list',
  description: 'List entries in a workspace directory.',
  inputSchema: listInput,
  async execute(input, context) {
    const absolute = resolveInside(context.workspaceRoot, input.path);
    const entries = (await readdir(absolute)).slice(0, 500);
    return { entries };
  },
};

export const fsSearchTool: ToolDefinition<
  z.infer<typeof searchInput>,
  { matches: Array<{ path: string; line: number; text: string }> }
> = {
  name: 'fs.search',
  description: 'Search file contents under a workspace path.',
  inputSchema: searchInput,
  async execute(input, context) {
    const absolute = resolveInside(context.workspaceRoot, input.path);
    const matches: Array<{ path: string; line: number; text: string }> = [];
    const pattern = new RegExp(input.pattern);
    const walk = async (dir: string): Promise<void> => {
      if (matches.length >= 200) return;
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name === '.git') continue;
          await walk(full);
        } else if (
          entry.isFile() &&
          (input.glob === undefined || entry.name.includes(input.glob.replace('*', '')))
        ) {
          const lines = (await readFile(full, 'utf8')).split('\n');
          lines.forEach((text, index) => {
            if (pattern.test(text) && matches.length < 200) {
              matches.push({
                path: relative(context.workspaceRoot, full),
                line: index + 1,
                text: bound(text),
              });
            }
          });
        }
      }
    };
    await stat(absolute);
    await walk(absolute);
    return { matches };
  },
};

export const filesystemTools = [fsReadTool, fsWriteTool, fsEditTool, fsListTool, fsSearchTool];
