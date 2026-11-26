export interface RunBadge {
  label: string;
  color: 'muted' | 'info' | 'warning' | 'accent' | 'danger';
}

/** Map the runtime lifecycle verbatim — the TUI never invents execution states. */
export function runBadge(state: string): RunBadge {
  switch (state) {
    case 'CREATED':
    case 'QUEUED':
      return { label: '⏸ queued', color: 'muted' };
    case 'RUNNING':
    case 'STREAMING':
      return { label: '⏵ streaming', color: 'info' };
    case 'WAITING_FOR_TOOL':
      return { label: '⚙ tool', color: 'info' };
    case 'WAITING_FOR_APPROVAL':
      return { label: '⚠ approval', color: 'warning' };
    case 'WAITING_FOR_CHILD':
      return { label: '⤷ child', color: 'info' };
    case 'COMPLETED':
      return { label: '✔ done', color: 'accent' };
    case 'FAILED':
      return { label: '✘ failed', color: 'danger' };
    case 'CANCELLED':
      return { label: '⊘ cancelled', color: 'muted' };
    default:
      return { label: 'idle', color: 'muted' };
  }
}
