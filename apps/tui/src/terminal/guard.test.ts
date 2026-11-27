import { describe, expect, it, vi } from 'vitest';
import { TerminalGuard, type TerminalHooks, type TerminalSink } from './guard.js';

function harness() {
  const writes: string[] = [];
  const sink: TerminalSink = { write: (text) => (writes.push(text), true) };
  const listeners = new Map<string, Array<() => void>>();
  let code: number | undefined;
  const hooks: TerminalHooks = {
    on: (event, listener) => {
      const existing = listeners.get(event) ?? [];
      existing.push(listener);
      listeners.set(event, existing);
    },
    off: (event, listener) => {
      listeners.set(
        event,
        (listeners.get(event) ?? []).filter((item) => item !== listener),
      );
    },
    exit: ((value?: number) => {
      code = value;
      throw new Error('exit');
    }) as never,
  };
  const fire = (event: string): void => {
    for (const listener of listeners.get(event) ?? []) listener();
  };
  return { writes, sink, hooks, fire, exitCode: () => code };
}

describe('terminal guard', () => {
  it('enters the alternate screen and restores exactly once', () => {
    const h = harness();
    const guard = new TerminalGuard(h.sink, h.hooks);
    guard.enter();
    guard.enter();
    guard.leave();
    guard.leave();
    expect(h.writes).toEqual(['\u001b[?1049h\u001b[?25l', '\u001b[?25h\u001b[?1049l']);
  });

  it('restores on SIGTERM before exiting', () => {
    const h = harness();
    new TerminalGuard(h.sink, h.hooks).enter();
    expect(() => h.fire('SIGTERM')).toThrow('exit');
    expect(h.writes[1]).toBe('\u001b[?25h\u001b[?1049l');
    expect(h.exitCode()).toBe(1);
  });

  it('restores on an uncaught exception', () => {
    const h = harness();
    new TerminalGuard(h.sink, h.hooks).enter();
    expect(() => h.fire('uncaughtException')).toThrow('exit');
    expect(h.writes).toHaveLength(2);
  });

  it('does nothing when no guard was entered', () => {
    const write = vi.fn();
    new TerminalGuard({ write }, harness().hooks).leave();
    expect(write).not.toHaveBeenCalled();
  });
});
