import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DEPENDENCIES,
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

  it('knows every declared internal dependency', () => {
    expect(ALLOWED_DEPENDENCIES['@conduit/api']).toEqual(['@conduit/core', '@conduit/shared']);
  });
});
