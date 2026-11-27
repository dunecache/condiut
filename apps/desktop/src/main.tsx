import { createRoot } from 'react-dom/client';
import { App } from './App';
import { createApiClient } from './api/client';
import { DesktopStore } from './store/store';
import './styles.css';

const container = document.getElementById('root');
if (container === null) throw new Error('Missing #root element');

const store = new DesktopStore();
const client = createApiClient();

void (async () => {
  await store.attach(client);
  await store.boot();
})().catch(() => {
  // Unexpected boot failures are already surfaced by the store's status/error fields.
});

createRoot(container).render(<App store={store} />);
