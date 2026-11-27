import { isValidElement, useState, type ReactNode } from 'react';

interface CodeBlockProps {
  language?: string;
  /** Class names produced by rehype-highlight, kept on the inert code element. */
  codeClassName?: string;
  children?: ReactNode;
}

/** Recover plain source from highlighted React nodes so Copy never includes markup. */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** Best-effort clipboard path for webviews without the async Clipboard API. */
function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  document.body.removeChild(area);
  return copied;
}

/** Fenced code with a language label and a copy action; the body is inert highlighted text. */
export function CodeBlock({ language = 'text', codeClassName, children }: CodeBlockProps): ReactNode {
  const [copied, setCopied] = useState(false);
  const source = textOf(children).replace(/\n$/, '');

  async function copy(): Promise<void> {
    if (navigator.clipboard?.writeText !== undefined) {
      try {
        await navigator.clipboard.writeText(source);
        setCopied(true);
        return;
      } catch {
        // Fall through to the legacy path below.
      }
    }
    if (legacyCopy(source)) setCopied(true);
  }

  return (
    <div className="code-block">
      <div className="code-block__bar">
        <span className="code-block__language">{language}</span>
        <button
          type="button"
          className="code-block__copy"
          onClick={() => void copy()}
          aria-label={copied ? 'Code copied' : 'Copy code'}
          title={copied ? 'Copied' : 'Copy code'}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="code-block__body">
        <code className={codeClassName}>{children}</code>
      </pre>
    </div>
  );
}
