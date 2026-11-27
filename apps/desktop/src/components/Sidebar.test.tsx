// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '../store/state';
import { Sidebar } from './Sidebar';

afterEach(cleanup);

const now = '2026-01-01T00:00:00.000Z';
const conversations: Session[] = [
  { id: 'sess_1', agentId: 'agent_desktop', label: 'First chat', state: 'idle', createdAt: now, updatedAt: now },
];

function setup() {
  const props = {
    conversations,
    activeSessionId: 'sess_1',
    filter: '',
    activeRequestIdBySession: {},
    filterRef: createRef<HTMLInputElement>(),
    open: true,
    onFilter: vi.fn(),
    onNewChat: vi.fn(),
    onSelect: vi.fn(),
    onRename: vi.fn(),
    onRemove: vi.fn(),
    onClose: vi.fn(),
  };
  render(<Sidebar {...props} />);
  return props;
}

describe('Sidebar', () => {
  it('filters conversations by label', () => {
    const props = setup();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filter conversations' }), {
      target: { value: 'nothing-matches' },
    });
    expect(props.onFilter).toHaveBeenCalledWith('nothing-matches');
  });

  it('renames inline with Enter and cancels with Escape', () => {
    const props = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Rename conversation' }));
    const input = screen.getByRole('textbox', { name: 'Conversation title' });
    fireEvent.change(input, { target: { value: 'Renamed chat' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onRename).toHaveBeenCalledWith('sess_1', 'Renamed chat');

    fireEvent.click(screen.getByRole('button', { name: 'Rename conversation' }));
    const second = screen.getByRole('textbox', { name: 'Conversation title' });
    fireEvent.change(second, { target: { value: 'Discard' } });
    fireEvent.keyDown(second, { key: 'Escape' });
    expect(props.onRename).toHaveBeenCalledTimes(1);
  });

  it('requires confirmation before deleting', () => {
    const props = setup();
    const confirmText = 'Delete this conversation? This cannot be undone.';
    expect(screen.queryByText(confirmText)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete conversation' }));
    const confirm = screen.getByRole('group', { name: 'Confirm delete' });
    expect(within(confirm).getByText(confirmText)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText(confirmText)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete conversation' }));
    const secondConfirm = screen.getByRole('group', { name: 'Confirm delete' });
    fireEvent.click(within(secondConfirm).getByRole('button', { name: 'Delete' }));
    expect(props.onRemove).toHaveBeenCalledWith('sess_1');
  });
});
