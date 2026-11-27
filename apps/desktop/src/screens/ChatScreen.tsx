import type { ReactNode } from 'react';
import { Composer } from '../components/Composer';
import { EmptyState } from '../components/EmptyState';
import { Transcript } from '../components/Transcript';
import { useDesktopStore } from '../store/hooks';
import type { DesktopStore } from '../store/store';

interface ChatScreenProps {
  store: DesktopStore;
}

/** Chat view: transcript plus the anchored composer, driven entirely by store snapshots. */
export function ChatScreen({ store }: ChatScreenProps): ReactNode {
  const state = useDesktopStore(store);
  const sessionId = state.activeSessionId;
  const rows = sessionId === null ? [] : (state.messagesBySession[sessionId] ?? []);
  const streaming =
    sessionId !== null && state.activeRequestIdBySession[sessionId] !== undefined;

  return (
    <div className="chat-screen">
      {sessionId === null || rows.length === 0 ? (
        <EmptyState
          hasConversations={state.conversations.length > 0}
          onNewChat={() => void store.newConversation()}
          onOpenSettings={() => store.openSettings()}
          onSuggestion={(prompt) => store.setDraft(prompt)}
        />
      ) : (
        <Transcript rows={rows} onRetry={(rowId) => void store.retry(rowId)} />
      )}
      <Composer
        value={state.draft}
        onChange={(value) => store.setDraft(value)}
        onSend={() => void store.send(state.draft)}
        onStop={() => void store.stop()}
        streaming={streaming}
        disabled={sessionId === null}
        connections={state.connections}
        selectedConnectionId={state.selectedConnectionId}
        modelId={state.modelId}
        onSelectConnection={(id, model) => store.selectConnection(id, model)}
        onOpenSettings={() => store.openSettings()}
      />
    </div>
  );
}
