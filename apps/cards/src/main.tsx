import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DEV_PEOPLE, type DevPerson, DevStore, LocalSecrets } from './store';
import './styles.css';

// Dev transport until the Spaces beta SDK lands: ?as=alice or ?as=bob.
const param = new URLSearchParams(location.search).get('as');
const as: DevPerson = param === 'bob' ? 'bob' : 'alice';
const store = new DevStore(as);
const secrets = new LocalSecrets(`pair-dev:secret:${as}:`);
const names = { [DEV_PEOPLE.alice.did]: DEV_PEOPLE.alice.name, [DEV_PEOPLE.bob.did]: DEV_PEOPLE.bob.name };

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App store={store} secrets={secrets} names={names} dev={{ as, reset: () => store.reset() }} />
    </StrictMode>,
  );
}
