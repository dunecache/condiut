import { describe, expect, it } from 'vitest';
import { findBoundaryViolations, readWorkspaceManifests } from '../boundary-check.mjs';

describe('workspace boundary integration', () => {
  it('finds no illegal dependency in the real workspace', () => {
    expect(findBoundaryViolations(readWorkspaceManifests())).toEqual([]);
  });
});
