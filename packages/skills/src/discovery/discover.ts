import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { SkillMeta } from '@conduit/shared';

export interface DiscoveredSkill extends SkillMeta {
  path: string;
  body: string;
  scope: 'global' | 'project';
}

export interface DiscoveryResult {
  skills: DiscoveredSkill[];
  errors: string[];
}

/** Parse SKILL.md frontmatter (name/description) and body without external dependencies. */
export function parseSkillDocument(content: string): {
  name: string;
  description: string;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
  if (match === null) throw new Error('SKILL.md must start with --- frontmatter');
  const meta: Record<string, string> = {};
  for (const line of (match[1] ?? '').split('\n')) {
    const index = line.indexOf(':');
    if (index > 0) meta[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  const name = meta['name'];
  const description = meta['description'];
  if (
    name === undefined ||
    name.length === 0 ||
    description === undefined ||
    description.length === 0
  ) {
    throw new Error('SKILL.md requires name and description in frontmatter');
  }
  return { name, description, body: (match[2] ?? '').trim() };
}

function readScope(
  dir: string,
  scope: DiscoveredSkill['scope'],
  errors: string[],
): DiscoveredSkill[] {
  if (!existsSync(dir)) return [];
  const skills: DiscoveredSkill[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = join(dir, entry.name, 'SKILL.md');
    if (!existsSync(file)) continue;
    try {
      const parsed = parseSkillDocument(readFileSync(file, 'utf8'));
      skills.push({ ...parsed, path: join(dir, entry.name), scope });
    } catch (error) {
      errors.push(`${file}: ${error instanceof Error ? error.message : 'malformed SKILL.md'}`);
    }
  }
  return skills;
}

/** Discover global (~/.conduit/skills) and project (<project>/skills) skills; project wins by name. */
export function discoverSkills(projectPath: string): DiscoveryResult {
  const errors: string[] = [];
  const globalSkills = readScope(join(homedir(), '.conduit', 'skills'), 'global', errors);
  const projectSkills = readScope(join(projectPath, 'skills'), 'project', errors);
  const byName = new Map<string, DiscoveredSkill>();
  for (const skill of [...globalSkills, ...projectSkills]) byName.set(skill.name, skill);
  return { skills: [...byName.values()], errors };
}
