import type { ReactNode } from 'react';
import type { Row } from '../store/state';
import { ErrorBlock } from './ErrorBlock';
import { Markdown } from './Markdown';
import { StreamingRow } from './StreamingRow';

interface MessageRowProps {
  row: Row;
  onRetry?: (rowId: string) => void;
}

/** Render one persisted or transient transcript row. */
export function MessageRow({ row, onRetry }: MessageRowProps): ReactNode {
  if (row.kind === 'error') {
    return (
      <div className="row row--error">
        <ErrorBlock
          message={row.message}
          onRetry={row.retry === undefined ? undefined : () => onRetry?.(row.id)}
        />
      </div>
    );
  }

  if (row.kind === 'assistant' && row.streaming) {
    return <StreamingRow content={row.content} />;
  }

  if (row.kind === 'user') {
    return (
      <article className="row row--user">
        <div className="row__meta">You</div>
        <div className="row__content row__content--plain">{row.content}</div>
      </article>
    );
  }

  if (row.kind === 'assistant') {
    return (
      <article className="row row--assistant">
        <div className="row__meta">
          Assistant
          {row.stopped ? <span className="row__badge">Stopped</span> : null}
        </div>
        <div className="row__content">
          <Markdown content={row.content} />
        </div>
      </article>
    );
  }

  return (
    <article className="row row--system">
      <div className="row__meta">{row.kind === 'tool' ? 'Tool' : 'System'}</div>
      <div className="row__content row__content--plain">{row.content}</div>
    </article>
  );
}
