import type { ReactNode } from 'react';
import { Markdown } from './Markdown';

interface StreamingRowProps {
  content: string;
}

/** Live assistant row: a subtle cursor plus explicit text so streaming is not colour-only. */
export function StreamingRow({ content }: StreamingRowProps): ReactNode {
  return (
    <article className="row row--assistant row--streaming" aria-live="polite" aria-busy="true">
      <div className="row__meta">
        <span className="stream-label">Generating…</span>
      </div>
      <div className="row__content">
        <Markdown content={content} />
        <span className="stream-cursor" aria-hidden="true" />
      </div>
    </article>
  );
}
