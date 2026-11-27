import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { ProviderConnection } from '../store/state';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  disabled: boolean;
  connections: ProviderConnection[];
  selectedConnectionId: string | null;
  modelId: string | null;
  onSelectConnection: (id: string, model?: string) => void;
  onOpenSettings: () => void;
}

/** Bottom-anchored composer with explicit keyboard affordances and a model picker. */
export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  disabled,
  connections,
  selectedConnectionId,
  modelId,
  onSelectConnection,
  onOpenSettings,
}: ComposerProps): ReactNode {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const selectedValue =
    selectedConnectionId === null
      ? ''
      : modelId === null
        ? selectedConnectionId
        : `${selectedConnectionId}::${modelId}`;

  useLayoutEffect(() => {
    const element = textarea.current;
    if (element === null) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 200)}px`;
  }, [value]);

  return (
    <div className="composer">
      <div className="composer__box">
        <textarea
          ref={textarea}
          className="composer__input"
          aria-label="Message"
          placeholder="Ask anything…"
          rows={1}
          value={value}
          disabled={disabled || streaming}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (!disabled && !streaming && value.trim().length > 0) onSend();
            } else if (event.key === 'Escape' && streaming) {
              event.preventDefault();
              onStop();
            }
          }}
        />
        <div className="composer__bar">
          <div className="composer__model">
            <label className="sr-only" htmlFor="model-select">
              Model
            </label>
            <select
              id="model-select"
              value={selectedValue}
              onChange={(event) => {
                const [connectionId, chosenModel] = event.target.value.split('::');
                if (connectionId !== undefined && connectionId.length > 0) {
                  onSelectConnection(connectionId, chosenModel);
                }
              }}
            >
              {connections.length === 0 ? (
                <option value="">No model configured</option>
              ) : (
                connections.flatMap((connection) =>
                  connection.modelIds.length === 0
                    ? [
                        <option key={connection.id} value={connection.id}>
                          {connection.name}
                        </option>,
                      ]
                    : connection.modelIds.map((model) => (
                        <option key={`${connection.id}::${model}`} value={`${connection.id}::${model}`}>
                          {connection.name} / {model}
                        </option>
                      )),
                )
              )}
            </select>
            {connections.length === 0 ? (
              <button type="button" className="link-button" onClick={onOpenSettings}>
                Configure a model
              </button>
            ) : null}
          </div>

          <div className="composer__actions">
            <span className="composer__hint">Enter to send · Shift+Enter newline</span>
            {streaming ? (
              <button type="button" className="button button--quiet" onClick={onStop} aria-label="Stop generation">
                Stop
              </button>
            ) : (
              <button
                type="button"
                className="button button--primary"
                onClick={onSend}
                disabled={disabled || value.trim().length === 0}
                aria-label="Send message"
              >
                Send
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
