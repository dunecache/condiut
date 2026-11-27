// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBlock } from './ErrorBlock';

afterEach(cleanup);

describe('ErrorBlock', () => {
  it('announces the message with an alert role', () => {
    render(<ErrorBlock message="Provider unavailable" />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Provider unavailable');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('offers Retry only when a retry action is supplied', () => {
    const onRetry = vi.fn();
    render(<ErrorBlock message="Offline" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
