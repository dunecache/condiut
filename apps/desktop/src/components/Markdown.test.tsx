// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

afterEach(cleanup);

describe('Markdown', () => {
  it('keeps raw HTML inert and renders normal formatting', () => {
    const { container } = render(
      <Markdown content={'<script>alert(1)</script>\n\n**safe**'} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');
    expect(screen.getByText('safe').tagName).toBe('STRONG');
  });

  it('renders fenced code with a language label and copy button', () => {
    const { container } = render(<Markdown content={'```ts\nconst value = 1;\n```'} />);
    expect(screen.getByText('ts')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeTruthy();
    expect(container.textContent).toContain('const value = 1;');
    expect(container.querySelector('pre')?.closest('.code-block')).not.toBeNull();
  });

  it('supports GFM tables without raw HTML', () => {
    const { container } = render(
      <Markdown content={'| a | b |\n| --- | --- |\n| 1 | 2 |'} />,
    );
    expect(container.querySelector('table')).not.toBeNull();
  });
});
