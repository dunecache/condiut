import { useEffect, useRef, type ReactNode } from 'react';
import type { Row } from '../store/state';
import { MessageRow } from './MessageRow';

interface TranscriptProps {
  rows: Row[];
  onRetry: (rowId: string) => void;
}

/** Scrollable transcript that follows the tail when a new row or delta arrives. */
export function Transcript({ rows, onRetry }: TranscriptProps): ReactNode {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = container.current;
    if (element !== null) element.scrollTop = element.scrollHeight;
  }, [rows]);

  return (
    <div className="transcript" ref={container} role="log" aria-label="Conversation transcript">
      <div className="transcript__inner">
        {rows.map((row) => (
          <MessageRow key={row.id} row={row} onRetry={onRetry} />
        ))}
      </div>
    </div>
  );
}
