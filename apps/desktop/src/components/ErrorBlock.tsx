import type { ReactNode } from 'react';

interface ErrorBlockProps {
  message: string;
  onRetry?: () => void;
}

/** Turn-scoped failure. The icon and wording carry the signal, not colour alone. */
export function ErrorBlock({ message, onRetry }: ErrorBlockProps): ReactNode {
  return (
    <div className="error-block" role="alert">
      <span className="error-block__icon" aria-hidden="true">
        !
      </span>
      <div className="error-block__body">
        <p className="error-block__message">{message}</p>
        {onRetry === undefined ? null : (
          <button type="button" className="button button--quiet" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
