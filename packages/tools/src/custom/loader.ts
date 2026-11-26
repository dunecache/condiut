import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ToolDefinition } from '../registry/definition.js';

export interface CustomToolLoadResult {
  tools: ToolDefinition<unknown, unknown>[];
  errors: string[];
}

function isTool(value: unknown): value is ToolDefinition<unknown, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const candidate = value as Partial<ToolDefinition<unknown, unknown>>;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.description === 'string' &&
    typeof candidate.execute === 'function' &&
    typeof candidate.inputSchema?.safeParse === 'function'
  );
}

/**
 * Discover project-level tool modules: conduit.tools.{ts,js,mjs} or tools/*.{ts,js,mjs}.
 * A broken module/tool is skipped with an actionable error — loading is never fatal to a session.
 */
export async function loadCustomTools(projectPath: string): Promise<CustomToolLoadResult> {
  const errors: string[] = [];
  const tools: ToolDefinition<unknown, unknown>[] = [];
  const files: string[] = [];

  for (const name of ['conduit.tools.ts', 'conduit.tools.js', 'conduit.tools.mjs']) {
    const path = join(projectPath, name);
    if (existsSync(path)) files.push(path);
  }
  const toolsDir = join(projectPath, 'tools');
  if (existsSync(toolsDir)) {
    for (const entry of readdirSync(toolsDir)) {
      if (/\.(ts|js|mjs)$/.test(entry)) files.push(join(toolsDir, entry));
    }
  }

  for (const file of files) {
    try {
      const module = (await import(pathToFileURL(file).href)) as {
        default?: unknown;
        tools?: unknown;
      };
      const exported = Array.isArray(module.default) ? module.default : module.tools;
      const candidates = Array.isArray(exported) ? exported : [exported];
      for (const candidate of candidates) {
        if (isTool(candidate)) tools.push(candidate);
        else
          errors.push(
            `${file}: tool export failed validation (name/description/inputSchema/execute required)`,
          );
      }
    } catch (error) {
      errors.push(
        `${file}: ${error instanceof Error ? error.message : 'failed to load custom tool module'}`,
      );
    }
  }
  return { tools, errors };
}

/** Respect per-agent enable lists; an absent list means enabled (definition defaults apply). */
export function enabledTools(
  tools: readonly ToolDefinition<unknown, unknown>[],
  enableList?: readonly string[],
): ToolDefinition<unknown, unknown>[] {
  if (enableList === undefined) return [...tools];
  const enabled = new Set(enableList);
  return tools.filter((tool) => enabled.has(tool.name));
}
