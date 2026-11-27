import { useState, type ReactNode, type RefObject } from 'react';
import type { Session } from '../store/state';

interface SidebarProps {
  conversations: Session[];
  activeSessionId: string | null;
  filter: string;
  activeRequestIdBySession: Record<string, string>;
  filterRef: RefObject<HTMLInputElement | null>;
  open: boolean;
  onFilter: (value: string) => void;
  onNewChat: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, label: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

/** Format a timestamp without throwing on malformed persisted values. */
function shortDate(value: string): string {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? '' : new Date(time).toLocaleDateString();
}

/** Conversation rail: filter, inline rename, and an explicit delete confirmation. */
export function Sidebar({
  conversations,
  activeSessionId,
  filter,
  activeRequestIdBySession,
  filterRef,
  open,
  onFilter,
  onNewChat,
  onSelect,
  onRename,
  onRemove,
  onClose,
}: SidebarProps): ReactNode {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const query = filter.trim().toLowerCase();
  const visible = conversations.filter((session) =>
    (session.label ?? 'New chat').toLowerCase().includes(query),
  );

  function startRename(session: Session): void {
    setEditingId(session.id);
    setEditLabel(session.label ?? '');
    setConfirmId(null);
  }

  function commitRename(id: string): void {
    if (editingId !== id) return;
    const label = editLabel.trim();
    if (label.length > 0) onRename(id, label);
    setEditingId(null);
  }

  return (
    <nav className={`sidebar${open ? ' sidebar--open' : ''}`} aria-label="Conversations">
      <div className="sidebar__top">
        <button type="button" className="button button--primary sidebar__new" onClick={onNewChat}>
          + New chat
        </button>
        <button
          type="button"
          className="button button--quiet sidebar__close"
          onClick={onClose}
          aria-label="Close conversations"
        >
          Close
        </button>
      </div>

      <label className="sidebar__filter">
        <span className="sr-only">Filter conversations</span>
        <input
          ref={filterRef}
          id="conversation-filter"
          type="search"
          value={filter}
          placeholder="Filter…"
          onChange={(event) => onFilter(event.target.value)}
        />
      </label>

      <ul className="conversation-list">
        {visible.map((session) => {
          const label = session.label ?? 'New chat';
          const streaming = activeRequestIdBySession[session.id] !== undefined;
          const date = shortDate(session.updatedAt);
          return (
            <li key={session.id} className="conversation-item">
              {editingId === session.id ? (
                <input
                  className="conversation-item__edit"
                  aria-label="Conversation title"
                  autoFocus
                  value={editLabel}
                  onChange={(event) => setEditLabel(event.target.value)}
                  onBlur={() => commitRename(session.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      commitRename(session.id);
                    } else if (event.key === 'Escape') {
                      setEditingId(null);
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  className={`conversation-item__select${
                    session.id === activeSessionId ? ' is-active' : ''
                  }`}
                  aria-current={session.id === activeSessionId ? 'page' : undefined}
                  onClick={() => onSelect(session.id)}
                >
                  <span className="conversation-item__title">{label}</span>
                  <span className="conversation-item__meta">
                    {streaming ? <span className="stream-label">Generating…</span> : null}
                    {date}
                  </span>
                </button>
              )}

              <div className="conversation-item__actions">
                <button
                  type="button"
                  className="icon-button"
                  title="Rename conversation"
                  aria-label="Rename conversation"
                  onClick={() => startRename(session)}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Delete conversation"
                  aria-label="Delete conversation"
                  onClick={() => setConfirmId(session.id)}
                >
                  Delete
                </button>
              </div>

              {confirmId === session.id ? (
                <div className="confirm" role="group" aria-label="Confirm delete" aria-live="polite">
                  <p>Delete this conversation? This cannot be undone.</p>
                  <button type="button" className="button button--quiet" onClick={() => setConfirmId(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="button button--danger"
                    onClick={() => {
                      onRemove(session.id);
                      setConfirmId(null);
                    }}
                  >
                    Delete
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
        {visible.length === 0 ? <li className="conversation-list__empty">No conversations</li> : null}
      </ul>
    </nav>
  );
}
