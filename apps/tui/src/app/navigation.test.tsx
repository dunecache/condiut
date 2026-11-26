import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import { App } from './app.js';
import { TuiStore } from '../store/store.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('TUI navigation', () => {
  it('visits all nine screens with tab', async () => {
    const store = new TuiStore();
    const app = render(<App store={store} />);
    expect(app.lastFrame()).toContain('Workspace');
    for (const label of [
      'Agents',
      'Teams',
      'Tasks',
      'Providers',
      'Tools',
      'Skills',
      'Workspaces',
      'Settings',
      'Workspace',
    ]) {
      app.stdin.write('\t');
      await tick();
      expect(app.lastFrame()).toContain(label);
    }
    app.unmount();
  });

  it('opens the command palette and help overlay', async () => {
    const store = new TuiStore();
    const app = render(<App store={store} />);
    app.stdin.write('?');
    await tick();
    expect(app.lastFrame()).toContain('Shortcuts');
    app.stdin.write('?');
    await tick();
    app.stdin.write('\u0010');
    await tick();
    expect(app.lastFrame()).toContain('command palette');
    app.unmount();
  });
});
