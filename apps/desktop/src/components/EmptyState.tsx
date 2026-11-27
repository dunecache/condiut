import type { ReactNode } from 'react';

interface EmptyStateProps {
  hasConversations: boolean;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onSuggestion: (prompt: string) => void;
}

const SUGGESTIONS = [
  'Explain this codebase in a few sentences',
  'Draft a short plan for my next change',
  'What should I read first in this project?',
];

/** First-run prompt. Suggestions are static strings, never generated content. */
export function EmptyState({
  hasConversations,
  onNewChat,
  onOpenSettings,
  onSuggestion,
}: EmptyStateProps): ReactNode {
  if (!hasConversations) {
    return (
      <div className="empty-state">
        <h1>Start a conversation</h1>
        <p>Conduit keeps your work local. Choose a provider, then ask anything.</p>
        <div className="empty-state__actions">
          <button type="button" className="button button--primary" onClick={onNewChat}>
            New chat
          </button>
          <button type="button" className="button button--quiet" onClick={onOpenSettings}>
            Configure a model
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="empty-state">
      <h1>What would you like to work on?</h1>
      <div className="empty-state__suggestions">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="suggestion"
            onClick={() => onSuggestion(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}
