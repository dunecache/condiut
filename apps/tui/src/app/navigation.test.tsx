import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import { App } from './app.js';
import { TuiStore } from '../store/store.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('TUI navigation', () => {
  it('cycles the five-screen ring', async () => {
    const store = new TuiStore();
    const app = render(<App store={store} />);
    expect(app.lastFrame()).toContain('[chat]');
    for (const label of ['sessions', 'tasks', 'workspaces', 'settings', 'chat']) {
      app.stdin.write('\t');
      await tick();
      expect(app.lastFrame()).toContain(`[${label}]`);
    }
    app.unmount();
  });

  it('opens the palette and help overlay from anywhere', async () => {
    const store = new TuiStore();
    const app = render(<App store={store} />);
    app.stdin.write('?');
    await tick();
    expect(app.lastFrame()).toContain('Shortcuts');
    store.setOverlay(null);
    await tick();
    app.stdin.write('\u000b');
    await tick();
    expect(app.lastFrame()).toContain('Search commands');
    app.unmount();
  });
});
