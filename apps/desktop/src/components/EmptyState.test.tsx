// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmptyState } from './EmptyState';

afterEach(cleanup);

describe('EmptyState (AC-01)', () => {
  it('shows the first-run heading and both actions when there are no conversations', () => {
    const onNewChat = vi.fn();
    const onOpenSettings = vi.fn();

    render(
      <EmptyState
        hasConversations={false}
        onNewChat={onNewChat}
        onOpenSettings={onOpenSettings}
        onSuggestion={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Start a conversation' })).toBeTruthy();
    expect(screen.getByText(/Conduit keeps your work local/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Configure a model' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Explain this codebase/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    fireEvent.click(screen.getByRole('button', { name: 'Configure a model' }));
    expect(onNewChat).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('offers static prompt suggestions once a conversation exists', () => {
    const onSuggestion = vi.fn();

    render(
      <EmptyState
        hasConversations
        onNewChat={vi.fn()}
        onOpenSettings={vi.fn()}
        onSuggestion={onSuggestion}
      />,
    );

    expect(screen.getByRole('heading', { name: 'What would you like to work on?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Explain this codebase in a few sentences' }));
    expect(onSuggestion).toHaveBeenCalledWith('Explain this codebase in a few sentences');
  });
});
