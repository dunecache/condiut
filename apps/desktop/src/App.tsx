import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { StatusLine } from './components/StatusLine';
import { SettingsScreen } from './components/SettingsScreen';
import { Sidebar } from './components/Sidebar';
import { useDesktopStore } from './store/hooks';
import type { DesktopStore } from './store/store';
import { ChatScreen } from './screens/ChatScreen';
import { tokens, type ThemeName } from './theme/tokens';

interface AppProps {
  store: DesktopStore;
}

/** Application shell. Global shortcuts are registered once; views subscribe to the store. */
export function App({ store }: AppProps): ReactNode {
  const state = useDesktopStore(store);
  const filterRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const modifier = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const snapshot = store.getSnapshot();
      if (modifier && key === 'n') {
        event.preventDefault();
        void store.newConversation();
      } else if (modifier && key === ',') {
        event.preventDefault();
        store.openSettings();
      } else if (modifier && key === 'f') {
        event.preventDefault();
        filterRef.current?.focus();
      } else if (modifier && event.shiftKey && key === 'c') {
        const rows =
          snapshot.activeSessionId === null
            ? []
            : (snapshot.messagesBySession[snapshot.activeSessionId] ?? []);
        const last = [...rows].reverse().find((row) => row.kind === 'assistant' && !row.streaming);
        if (last !== undefined && last.kind === 'assistant' && navigator.clipboard?.writeText) {
          event.preventDefault();
          void navigator.clipboard.writeText(last.content);
        }
      } else if (event.key === 'Escape') {
        if (snapshot.settingsOpen) {
          store.closeSettings();
        } else if (
          snapshot.activeSessionId !== null &&
          snapshot.activeRequestIdBySession[snapshot.activeSessionId] !== undefined
        ) {
          event.preventDefault();
          void store.stop();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);

  const cssVars = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(tokens[state.theme]).map(([key, value]) => [`--${key}`, value]),
      ) as unknown as CSSProperties,
    [state.theme],
  );

  const title = state.conversations.find((item) => item.id === state.activeSessionId)?.label ?? 'Conduit';
  const connection = state.connections.find((item) => item.id === state.selectedConnectionId);

  return (
    <div className="app" data-theme={state.theme} style={cssVars}>
      <header className="titlebar">
        <button
          type="button"
          className="icon-button sidebar-toggle"
          aria-label="Toggle conversations"
          onClick={() => store.toggleSidebar()}
        >
          ☰
        </button>
        <span className="titlebar__brand">Conduit</span>
        <span className="titlebar__title">{title}</span>
        <button
          type="button"
          className="button button--quiet"
          onClick={() => store.openSettings()}
          aria-label="Open settings"
        >
          Settings
        </button>
      </header>

      {state.error === undefined ? null : (
        <div className="global-error" role="alert">
          <span>{state.error}</span>
          <button type="button" className="button button--quiet" onClick={() => void store.boot()}>
            Retry
          </button>
        </div>
      )}

      <div className="workspace">
        <Sidebar
          conversations={state.conversations}
          activeSessionId={state.activeSessionId}
          filter={state.filter}
          activeRequestIdBySession={state.activeRequestIdBySession}
          filterRef={filterRef}
          open={state.sidebarOpen}
          onFilter={(value) => store.setFilter(value)}
          onNewChat={() => void store.newConversation()}
          onSelect={(id) => void store.select(id)}
          onRename={(id, label) => void store.rename(id, label)}
          onRemove={(id) => void store.remove(id)}
          onClose={() => store.toggleSidebar()}
        />
        <main className="main-pane">
          {state.settingsOpen ? (
            <SettingsScreen
              connections={state.connections}
              testResults={state.testResults}
              theme={state.theme}
              onCreate={(input) => store.createConnection(input)}
              onTest={(id) => void store.testConnection(id)}
              onTheme={(theme: ThemeName) => store.setTheme(theme)}
            />
          ) : (
            <ChatScreen store={store} />
          )}
        </main>
      </div>

      <StatusLine
        status={state.status}
        statusMessage={state.statusMessage}
        connectionLabel={connection?.name}
        model={state.modelId}
      />
    </div>
  );
}
