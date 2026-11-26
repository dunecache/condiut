import { realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { ToolError } from '@conduit/shared';

/** Resolve a user path inside the workspace root, rejecting lexical and symlink escapes. */
export function resolveInside(root: string, candidate: string): string {
  const base = realpathSync(root);
  const absolute = isAbsolute(candidate) ? resolve(candidate) : resolve(base, candidate);
  assertInside(base, absolute);

  // Existing paths (or their nearest existing parent) must also stay inside after symlinks.
  let probe = absolute;
  for (;;) {
    try {
      assertInside(base, realpathSync(probe));
      break;
    } catch (error) {
      if (error instanceof ToolError) throw error;
      const parent = resolve(probe, '..');
      if (parent === probe) break;
      probe = parent;
    }
  }
  return absolute;
}

function assertInside(base: string, target: string): void {
  const rel = relative(base, target);
  if (rel.startsWith('..') || isAbsolute(rel) || rel === '..') {
    throw new ToolError('path escapes workspace root', { details: { path: target } });
  }
  if (target !== base && !target.startsWith(`${base}${sep}`)) {
    throw new ToolError('path escapes workspace root', { details: { path: target } });
  }
}
