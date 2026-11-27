/** True while the runtime may still emit output for this run. */
export function isActiveRun(state: string): boolean {
  return (
    state === 'CREATED' ||
    state === 'QUEUED' ||
    state === 'RUNNING' ||
    state === 'STREAMING' ||
    state === 'WAITING_FOR_TOOL' ||
    state === 'WAITING_FOR_APPROVAL' ||
    state === 'WAITING_FOR_CHILD'
  );
}

export interface RunBadge {
  label: string;
  color: 'muted' | 'info' | 'warning' | 'accent' | 'danger';
}

/** Map the runtime lifecycle verbatim — the TUI never invents execution states. */
export function runBadge(state: string, ascii = false): RunBadge {
  const g = ascii
    ? {
        spinner: '|',
        approval: '!',
        child: '\\_',
        success: 'ok',
        failure: 'x',
        cancelled: '--',
        pending: '.',
      }
    : {
        spinner: '⠋',
        approval: '◆',
        child: '└',
        success: '✓',
        failure: '✗',
        cancelled: '⊘',
        pending: '·',
      };
  switch (state) {
    case 'CREATED':
    case 'QUEUED':
      return { label: `${g.pending} queued`, color: 'muted' };
    case 'RUNNING':
    case 'STREAMING':
      return { label: `${g.spinner} running`, color: 'accent' };
    case 'WAITING_FOR_TOOL':
      return { label: `${g.spinner} waiting for tool`, color: 'accent' };
    case 'WAITING_FOR_APPROVAL':
      return { label: `${g.approval} waiting for you`, color: 'warning' };
    case 'WAITING_FOR_CHILD':
      return { label: `${g.spinner} waiting for agent`, color: 'accent' };
    case 'COMPLETED':
      return { label: `${g.success} done`, color: 'accent' };
    case 'FAILED':
      return { label: `${g.failure} failed`, color: 'danger' };
    case 'CANCELLED':
      return { label: `${g.cancelled} cancelled`, color: 'muted' };
    default:
      return { label: 'idle', color: 'muted' };
  }
}
