import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from '@conduit/api';

describe('@conduit/api', () => {
  it('exposes its package name from the public entrypoint', () => {
    expect(PACKAGE_NAME).toBe('@conduit/api');
  });
});
