import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discoverSkills, parseSkillDocument } from './discovery/discover.js';
import { SkillCatalog } from './lazy/catalog.js';

const created: string[] = [];
afterEach(() => {
  while (created.length > 0) rmSync(created.pop() as string, { recursive: true, force: true });
});

function project() {
  const root = mkdtempSync(join(tmpdir(), 'conduit-skills-'));
  created.push(root);
  return root;
}

describe('skills', () => {
  it('parses frontmatter and rejects malformed documents', () => {
    const parsed = parseSkillDocument(
      '---\nname: review\ndescription: code review\n---\nFull body here.\n',
    );
    expect(parsed).toEqual({ name: 'review', description: 'code review', body: 'Full body here.' });
    expect(() => parseSkillDocument('no frontmatter')).toThrow();
  });

  it('reports malformed SKILL.md without failing discovery', () => {
    const root = project();
    const dir = join(root, 'skills', 'broken');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'SKILL.md'), 'invalid');
    const result = discoverSkills(root);
    expect(result.skills).toEqual([]);
    expect(result.errors[0]).toMatch(/malformed|frontmatter/);
  });

  it('lazy-loads from a discovered skill with supporting files', () => {
    const root = project();
    const dir = join(root, 'skills', 'review');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'SKILL.md'),
      '---\nname: review\ndescription: reviews code\n---\nFULL BODY SECRET\n',
    );
    writeFileSync(join(dir, 'REFERENCE.md'), 'reference content');
    const discovered = discoverSkills(root);
    const catalog = new SkillCatalog(discovered.skills);
    const prompt = catalog.descriptionPrompt();
    expect(prompt).toContain('reviews code');
    expect(prompt).not.toContain('FULL BODY SECRET');
    const loaded = catalog.load('review');
    expect(loaded.body).toContain('FULL BODY SECRET');
    expect(loaded.supportingFiles['REFERENCE.md']).toBe('reference content');
    expect(catalog.load('review').loads).toBe(1);
  });
});
