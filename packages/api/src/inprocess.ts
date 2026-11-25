import type { ConduitEventStream, ConduitApiServices } from './contracts/index.js';

/** The object a core implementation must provide to the API boundary. */
export interface ConduitApiCore {
  services: ConduitApiServices;
  events: ConduitEventStream;
}

/** Typed facade consumed by the TUI, CLI, and future desktop app. */
export interface ConduitApi extends ConduitApiCore {
  close(): Promise<void>;
}

/** In-process adapter: zero transport, same contract as every future client. */
export function createInProcessApi(core: ConduitApiCore): ConduitApi {
  return {
    services: core.services,
    events: core.events,
    close: async () => undefined,
  };
}
