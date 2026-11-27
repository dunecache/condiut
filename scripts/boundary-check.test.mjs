import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DEPENDENCIES,
  findAiSdkLeaks,
  findBoundaryViolations,
  readWorkspaceManifests,
} from './boundary-check.mjs';

describe('boundary checker (AGENTS.md §5)', () => {
  it('accepts the real workspace manifests', () => {
    expect(findBoundaryViolations(readWorkspaceManifests())).toEqual([]);
  });

  it('fails when a fake illegal dependency is added', () => {
    const violations = findBoundaryViolations([
      { name: '@conduit/shared', dependencies: { '@conduit/core': 'workspace:*' } },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('@conduit/shared');
    expect(violations[0]).toContain('@conduit/core');
    expect(violations[0]).toContain('violates AGENTS.md §5');
  });

  it('fails when an app imports core instead of the API', () => {
    const violations = findBoundaryViolations([
      { name: '@conduit/tui', devDependencies: { '@conduit/core': 'workspace:*' } },
    ]);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('@conduit/tui');
    expect(violations[0]).toContain('@conduit/core');
  });

  it('proves AI SDK imports stay inside providers (ADR-002)', () => {
    expect(findAiSdkLeaks()).toEqual([]);
    const root = mkdtempSync(join(tmpdir(), 'conduit-leak-'));
    try {
      mkdirSync(join(root, 'packages', 'core', 'src'), { recursive: true });
      writeFileSync(
        join(root, 'packages', 'core', 'src', 'leak.ts'),
        "import { generateText } from 'ai';\n",
      );
      expect(findAiSdkLeaks(root)).toEqual(['packages/core/src/leak.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('knows every declared internal dependency', () => {
    expect(ALLOWED_DEPENDENCIES['@conduit/api']).toEqual(['@conduit/core', '@conduit/shared']);
    expect(ALLOWED_DEPENDENCIES['@conduit/desktop']).toEqual(['@conduit/api']);
  });
});
