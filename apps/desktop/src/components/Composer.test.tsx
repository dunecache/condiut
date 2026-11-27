// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderConnection } from '../store/state';
import { Composer } from './Composer';

afterEach(cleanup);

const connections: ProviderConnection[] = [
  {
    id: 'conn_1',
    name: 'Local',
    modelIds: ['gpt-4o-mini', 'gpt-4o'],
    isDefault: true,
    requestConfig: {},
    status: 'active',
  },
];

function setup(overrides: Partial<Parameters<typeof Composer>[0]> = {}) {
  const props = {
    value: 'hello',
    onChange: vi.fn(),
    onSend: vi.fn(),
    onStop: vi.fn(),
    streaming: false,
    disabled: false,
    connections,
    selectedConnectionId: 'conn_1',
    modelId: 'gpt-4o-mini',
    onSelectConnection: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
  render(<Composer {...props} />);
  return props;
}

describe('Composer', () => {
  it('sends on Enter but inserts a newline on Shift+Enter', () => {
    const props = setup();
    const input = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(props.onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onSend).toHaveBeenCalledTimes(1);
  });

  it('replaces Send with Stop while streaming and stops on Escape', () => {
    const props = setup({ streaming: true });
    expect(screen.queryByRole('button', { name: 'Stop generation' })).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Send message' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Message' }), { key: 'Escape' });
    expect(props.onStop).toHaveBeenCalledTimes(1);
  });

  it('selects a connection and model', () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText('Model'), {
      target: { value: 'conn_1::gpt-4o' },
    });
    expect(props.onSelectConnection).toHaveBeenCalledWith('conn_1', 'gpt-4o');
  });
});
