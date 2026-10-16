import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App, { ROUTER_FUTURE_FLAGS } from '../App';
import { AuthProvider } from '../auth/AuthContext';

/** Renders the whole app at `path` (may include a ?query) with optional router `state`. */
export function renderApp(path = '/signup', state = undefined) {
  const [pathname, query] = path.split('?');
  const search = query ? `?${query}` : '';
  return render(
    <MemoryRouter initialEntries={[{ pathname, search, state }]} future={ROUTER_FUTURE_FLAGS}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}
