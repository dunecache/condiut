import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DiscoveredSkill } from '../discovery/discover.js';

export interface LoadedSkill {
  name: string;
  description: string;
  body: string;
  supportingFiles: Record<string, string>;
  loads: number;
}

/**
 * Descriptions are always visible; bodies and supporting files load only on selection and exactly
 * once (token-footprint discipline).
 */
export class SkillCatalog {
  private readonly byName = new Map<string, DiscoveredSkill>();
  private readonly loaded = new Map<string, LoadedSkill>();

  constructor(
    skills: readonly DiscoveredSkill[],
    private readonly enabled?: readonly string[],
  ) {
    for (const skill of skills) {
      if (enabled !== undefined && !enabled.includes(skill.name)) continue;
      this.byName.set(skill.name, skill);
    }
  }

  summaries(): Array<{ name: string; description: string }> {
    return [...this.byName.values()].map(({ name, description }) => ({ name, description }));
  }

  /** Prompt fragment with names + descriptions only — never bodies. */
  descriptionPrompt(): string {
    return this.summaries()
      .map((skill) => `- ${skill.name}: ${skill.description}`)
      .join('\n');
  }

  load(name: string): LoadedSkill {
    const cached = this.loaded.get(name);
    if (cached !== undefined) return { ...cached, loads: cached.loads };
    const skill = this.byName.get(name);
    if (skill === undefined) throw new Error(`skill not found or disabled: ${name}`);
    const supportingFiles: Record<string, string> = {};
    // Supporting files are read relative to the skill directory; existence checks are enforced by readFile.
    for (const file of ['REFERENCE.md', 'examples.md']) {
      try {
        supportingFiles[file] = readFileSync(join(skill.path, file), 'utf8');
      } catch {
        // Optional supporting file.
      }
    }
    const loaded: LoadedSkill = {
      name: skill.name,
      description: skill.description,
      body: skill.body,
      supportingFiles,
      loads: 1,
    };
    this.loaded.set(name, loaded);
    return loaded;
  }

  resolveRelative(name: string, file: string): string {
    const skill = this.byName.get(name);
    if (skill === undefined) throw new Error(`skill not found: ${name}`);
    return resolve(skill.path, file);
  }
}
