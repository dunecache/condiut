import { createConduitCore as createCore, type ConduitCoreOptions } from '@conduit/core';
import type { ConduitApiServices } from './contracts/index.js';
import { createInProcessApi, type ConduitApi } from './inprocess.js';

/**
 * The only composition root clients are allowed to import (apps/* → api only).
 * Delegates to core and exposes the typed in-process API facade.
 */
export function createConduitCore(options: ConduitCoreOptions): ConduitApi {
  const core = createCore(options);
  const api = createInProcessApi({
    services: core.services as unknown as ConduitApiServices,
    events: core.eventStream,
  });
  return {
    services: api.services,
    events: api.events,
    close: async () => core.close(),
  };
}

export type { ConduitCoreOptions } from '@conduit/core';
