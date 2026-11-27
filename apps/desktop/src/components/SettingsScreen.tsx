import { useState, type FormEvent, type ReactNode } from 'react';
import type { ConnectionTestResult, ProviderConnection } from '../store/state';
import type { NewConnectionInput } from '../store/store';
import type { ThemeName } from '../theme/tokens';

interface SettingsScreenProps {
  connections: ProviderConnection[];
  testResults: Record<string, ConnectionTestResult>;
  theme: ThemeName;
  onCreate: (input: NewConnectionInput) => Promise<void> | void;
  onTest: (id: string) => void;
  onTheme: (theme: ThemeName) => void;
}

/** Full-pane settings view. The API key field is write-only: it never enters shared state. */
export function SettingsScreen({
  connections,
  testResults,
  theme,
  onCreate,
  onTest,
  onTheme,
}: SettingsScreenProps): ReactNode {
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [modelIds, setModelIds] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (name.trim().length === 0) return;
    await onCreate({
      name: name.trim(),
      baseUrl: baseUrl.trim(),
      apiKey,
      modelIds: modelIds
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
      isDefault,
    });
    setApiKey('');
    setSaved(true);
  }

  return (
    <section className="settings" aria-label="Settings">
      <header className="settings__header">
        <h1>Settings</h1>
        <p>Configure a provider connection. Keys are stored in the local encrypted vault.</p>
      </header>

      <div className="settings__grid">
        <section className="settings__panel" aria-labelledby="connections-heading">
          <h2 id="connections-heading">Connections</h2>
          {connections.length === 0 ? (
            <p className="muted">No connections yet. Add one below.</p>
          ) : (
            <ul className="connection-list">
              {connections.map((connection) => {
                const result = testResults[connection.id];
                return (
                  <li key={connection.id} className="connection">
                    <div className="connection__main">
                      <strong>{connection.name}</strong>
                      <span className="muted">
                        {connection.modelIds.join(', ') || 'No models listed'}
                        {connection.isDefault ? ' · default' : ''}
                      </span>
                      <span className="muted">
                        {connection.credentialRef === undefined ? 'No key stored' : 'Key stored'}
                      </span>
                      {result === undefined ? null : (
                        <span className={result.ok ? 'connection__ok' : 'connection__error'}>
                          {result.ok ? 'Connected' : 'Failed'} · {result.message}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={() => onTest(connection.id)}
                    >
                      Test
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="settings__panel" aria-labelledby="add-connection-heading">
          <h2 id="add-connection-heading">Add a connection</h2>
          <form onSubmit={(event) => void submit(event)} className="form">
            <label>
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
            <label>
              Base URL (optional)
              <input
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="https://api.example.com/v1"
              />
            </label>
            <label>
              API key
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              Models (comma separated)
              <input
                value={modelIds}
                onChange={(event) => setModelIds(event.target.value)}
                placeholder="gpt-4o-mini, gpt-4o"
              />
            </label>
            <label className="form__check">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(event) => setIsDefault(event.target.checked)}
              />
              Use as default
            </label>
            <button type="submit" className="button button--primary">
              Save connection
            </button>
            {saved ? <p className="form__note">Connection saved.</p> : null}
          </form>
        </section>

        <section className="settings__panel" aria-labelledby="preferences-heading">
          <h2 id="preferences-heading">Preferences</h2>
          <label>
            Theme
            <select value={theme} onChange={(event) => onTheme(event.target.value as ThemeName)}>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </label>
        </section>
      </div>
    </section>
  );
}
