import type { ReactNode } from 'react';
import type { CoreStatusState } from '../api/client';

interface StatusLineProps {
  status: CoreStatusState;
  statusMessage?: string;
  connectionLabel?: string;
  model?: string | null;
}

const STATUS_LABEL: Record<CoreStatusState, string> = {
  starting: 'starting core',
  ready: 'ready',
  closing: 'closing',
  error: 'error',
};

/** Bottom status strip: state, selected model and a shortcut hint. */
export function StatusLine({
  status,
  statusMessage,
  connectionLabel,
  model,
}: StatusLineProps): ReactNode {
  const detail =
    statusMessage ?? [connectionLabel, model].filter((part) => part !== undefined && part !== null).join(' / ');
  return (
    <footer className="status-line" role="status" aria-live="polite">
      <span className="status-line__state">
        <span className="status-dot" aria-hidden="true" />
        {STATUS_LABEL[status]}
      </span>
      {detail.length > 0 ? <span className="status-line__detail">{detail}</span> : null}
      <span className="status-line__hint">Ctrl+, settings</span>
    </footer>
  );
}
