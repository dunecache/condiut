import { render } from 'ink';
import { createConduitCore } from '@conduit/api';
import { App } from './app/app.js';
import { TuiStore } from './store/store.js';
import { loadSettings } from './store/settings.js';

export interface TuiOptions {
  dataDir: string;
  workspaceRoot?: string;
  api?: Parameters<typeof createConduitCore>[0];
}

/** Start the TUI against the typed API — the TUI never imports core/runtime directly. */
export function startTui(options: TuiOptions) {
  if (!process.stdout.isTTY) {
    console.error(
      'conduit TUI requires an interactive terminal (TTY). Run it directly, not piped.',
    );
    process.exitCode = 1;
    return undefined;
  }
  const core = createConduitCore({
    dataDir: options.dataDir,
    ...(options.workspaceRoot !== undefined ? { workspaceRoot: options.workspaceRoot } : {}),
  });
  const store = new TuiStore(loadSettings());
  store.attach(core);
  return render(<App store={store} />, {
    alternateScreen: true,
    exitOnCtrlC: true,
    patchConsole: true,
  });
}
