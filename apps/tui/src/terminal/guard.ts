/**
 * Ownership of the terminal screen.
 *
 * The app uses the alternate screen so its scroll view is virtualised and the user's scrollback is
 * untouched. Restoration is registered on every abnormal exit path — normal unmount, `exit`,
 * `SIGTERM`, `SIGINT` and an uncaught exception — because a crashed TUI that leaves the terminal in
 * the alternate screen destroys the user's scrollback.
 */

const ENTER = '\u001b[?1049h\u001b[?25l';
const LEAVE = '\u001b[?25h\u001b[?1049l';

export interface TerminalSink {
  write(text: string): boolean;
}

export interface TerminalHooks {
  on(event: string, listener: () => void): void;
  off(event: string, listener: () => void): void;
  exit(code?: number): never;
}

/** Enter/leave the alternate screen with idempotent, crash-safe restoration. */
export class TerminalGuard {
  private active = false;
  private readonly onExit = (): void => this.leave();
  private readonly onSignal = (): void => this.terminate(1);
  private readonly onCrash = (): void => this.terminate(1);

  constructor(
    private readonly sink: TerminalSink,
    private readonly hooks: TerminalHooks = process as unknown as TerminalHooks,
  ) {}

  /** Capture the terminal and register restoration handlers. */
  enter(): void {
    if (this.active) return;
    this.active = true;
    this.sink.write(ENTER);
    this.hooks.on('exit', this.onExit);
    this.hooks.on('SIGTERM', this.onSignal);
    this.hooks.on('SIGINT', this.onSignal);
    this.hooks.on('uncaughtException', this.onCrash);
  }

  /** Restore the terminal exactly once. */
  leave(): void {
    if (!this.active) return;
    this.active = false;
    for (const event of ['SIGTERM', 'SIGINT', 'uncaughtException', 'exit']) {
      const listener =
        event === 'SIGTERM' || event === 'SIGINT'
          ? this.onSignal
          : event === 'uncaughtException'
            ? this.onCrash
            : this.onExit;
      this.hooks.off(event, listener);
    }
    this.sink.write(LEAVE);
  }

  /** Restore first, then exit — never leave the shell in the alternate screen. */
  private terminate(code: number): never {
    this.leave();
    return this.hooks.exit(code);
  }
}
