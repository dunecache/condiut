import { ValidationError } from '@conduit/shared';

export interface LimitConfig {
  maxDepth: number;
  maxBudgetTokens?: number;
  childTimeoutMs: number;
}

export const DEFAULT_LIMITS: LimitConfig = { maxDepth: 2, childTimeoutMs: 60_000 };

/** Depth violations fail structurally and name the offending chain. */
export function assertDepth(
  depth: number,
  config: LimitConfig = DEFAULT_LIMITS,
  chain: string[] = [],
): void {
  if (depth > config.maxDepth) {
    throw new ValidationError('max nesting depth exceeded', {
      details: {
        depth,
        maxDepth: config.maxDepth,
        chain: [...chain, `depth:${depth}`].join(' > '),
      },
    });
  }
}

export function assertBudget(
  used: number,
  requested: number,
  config: LimitConfig = DEFAULT_LIMITS,
): void {
  if (config.maxBudgetTokens !== undefined && used + requested > config.maxBudgetTokens) {
    throw new ValidationError('token budget exhausted', {
      details: { used, requested, max: config.maxBudgetTokens },
    });
  }
}

/** Cancellation cascade registry: cancelling a parent cancels all descendants. */
export class CancelCascade {
  private readonly children = new Map<string, Set<string>>();

  register(parentId: string, childId: string): void {
    const set = this.children.get(parentId) ?? new Set<string>();
    set.add(childId);
    this.children.set(parentId, set);
  }

  cancel(rootId: string): string[] {
    const visited: string[] = [];
    const walk = (id: string): void => {
      for (const child of this.children.get(id) ?? []) {
        if (visited.includes(child)) continue;
        visited.push(child);
        walk(child);
      }
    };
    walk(rootId);
    return visited;
  }
}
