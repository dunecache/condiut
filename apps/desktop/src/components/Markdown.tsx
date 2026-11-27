import { Children, isValidElement, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './CodeBlock';

interface MarkdownProps {
  content: string;
}

/** Extract the highlighted `<code>` child from a fenced `<pre>` without evaluating any HTML. */
const components: Components = {
  pre({ children }) {
    const child = Children.toArray(children)[0];
    if (isValidElement<{ className?: string; children?: ReactNode }>(child)) {
      const className = child.props.className ?? '';
      const match = /language-([\w-]+)/.exec(className);
      return (
        <CodeBlock language={match?.[1] ?? 'text'} codeClassName={className}>
          {child.props.children}
        </CodeBlock>
      );
    }
    return <pre>{children}</pre>;
  },
  a({ href, children }) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
};

/**
 * GFM prose with local highlighting. No `rehype-raw` and no `dangerouslySetInnerHTML`: assistant
 * content is untrusted and raw HTML stays visible as text.
 */
export function Markdown({ content }: MarkdownProps): ReactNode {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
