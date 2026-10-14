import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App, { ROUTER_FUTURE_FLAGS } from '../App';

export function renderApp(pathname = '/signup', state = undefined) {
  return render(
    <MemoryRouter initialEntries={[{ pathname, state }]} future={ROUTER_FUTURE_FLAGS}>
      <App />
    </MemoryRouter>,
  );
}
