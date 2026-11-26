import type { PermissionRule } from '@conduit/shared';
import { describe, expect, it } from 'vitest';
import { evaluatePermission, matchesPattern } from './engine.js';

const rules: PermissionRule[] = [
  { tool: '*', effect: 'ask', resources: ['*'] },
  { tool: 'fs.read', effect: 'allow', resources: ['/repo/public/*'] },
  { tool: 'fs.read', effect: 'deny', resources: ['/repo/private/*'] },
  { tool: 'term.exec', effect: 'deny', resources: ['*'] },
];

describe('permission policy engine', () => {
  it('denies unknown tools and respects precedence', () => {
    expect(evaluatePermission(rules, { tool: 'mystery' }).effect).toBe('ask');
    expect(evaluatePermission([], { tool: 'fs.read' }).effect).toBe('deny');
    // ask outranks allow regardless of specificity (deny > ask > allow).
    expect(
      evaluatePermission(rules, { tool: 'fs.read', resource: '/repo/public/a.txt' }).effect,
    ).toBe('ask');
    expect(
      evaluatePermission(rules, { tool: 'fs.read', resource: '/repo/private/secret.txt' }).effect,
    ).toBe('deny');
    expect(evaluatePermission(rules, { tool: 'term.exec', resource: 'anything' }).effect).toBe(
      'deny',
    );
  });

  it('prefers the most specific matching rule at the same precedence', () => {
    const specific: PermissionRule[] = [
      { tool: 'fs.read', effect: 'allow', resources: ['/repo/*'] },
      { tool: 'fs.read', effect: 'allow', resources: ['/repo/very/specific/*'] },
    ];
    expect(
      evaluatePermission(specific, { tool: 'fs.read', resource: '/repo/very/specific/a' }).rule
        ?.resources[0],
    ).toBe('/repo/very/specific/*');
  });

  it('matches glob patterns', () => {
    expect(matchesPattern('*.ts', 'index.ts')).toBe(true);
    expect(matchesPattern('/repo/**', '/repo/a/b')).toBe(true);
    expect(matchesPattern('*.ts', 'index.js')).toBe(false);
  });
});
