// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CodeBlock } from './CodeBlock';
import { Markdown } from './Markdown';

const writeText = vi.fn(async (_text: string): Promise<void> => undefined);

beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});

afterEach(cleanup);

describe('code-block copy (AC-07)', () => {
  it('copies the exact plain source without markup', async () => {
    const source = 'const value: number = 42;';

    render(<CodeBlock language="ts">{source}</CodeBlock>);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(source);
    expect(screen.getByRole('button', { name: 'Code copied' })).toBeTruthy();
  });

  it('copies exact source from a highlighted Markdown fence', async () => {
    render(<Markdown content={'```ts\nconst value = 1;\n```'} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    // `textOf` must recover text from rehype-highlight spans and drop the fence newline only.
    expect(writeText).toHaveBeenCalledWith('const value = 1;');
  });
});
