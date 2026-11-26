import type { PermissionRule } from '@conduit/shared';

export interface PermissionRequest {
  tool: string;
  resource?: string;
}

export interface PermissionDecision {
  effect: 'allow' | 'ask' | 'deny';
  rule?: PermissionRule;
}

const rank = { deny: 3, ask: 2, allow: 1 } as const;

/** Translate a resource glob into a regex; an empty pattern matches everything. */
export function matchesPattern(pattern: string, resource: string): boolean {
  if (pattern === '*' || pattern === '') return true;
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`).test(resource);
}

/**
 * Pure policy evaluation: deny > ask > allow, and the most specific matching rule wins.
 * Unknown tools always default to deny (AGENTS.md §12).
 */
export function evaluatePermission(
  rules: readonly PermissionRule[],
  request: PermissionRequest,
): PermissionDecision {
  let best: PermissionDecision | undefined;
  for (const rule of rules) {
    if (rule.tool !== '*' && rule.tool !== request.tool) continue;
    const resource = request.resource ?? '';
    if (
      rule.resources.length > 0 &&
      !rule.resources.some((pattern) => matchesPattern(pattern, resource))
    )
      continue;
    const specificity = rule.resources.reduce((max, pattern) => Math.max(max, pattern.length), 0);
    if (
      best === undefined ||
      rank[rule.effect] > rank[best.effect] ||
      (rank[rule.effect] === rank[best.effect] &&
        specificity > (best.rule?.resources.reduce((m, p) => Math.max(m, p.length), 0) ?? 0))
    ) {
      best = { effect: rule.effect, rule };
    }
  }
  return best ?? { effect: 'deny' };
}
