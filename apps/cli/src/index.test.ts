import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from '@conduit/cli';

describe('@conduit/cli', () => {
  it('exposes its package name from the public entrypoint', () => {
    expect(PACKAGE_NAME).toBe('@conduit/cli');
  });
});
