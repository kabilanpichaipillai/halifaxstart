import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { adminLogIn } from '../api/mockAuthApi';
import { renderApp } from '../test/renderApp';

// #52b (A7): the Assistant page is reachable from the admin menu.
describe('Admin menu (#52b, A7)', () => {
  it('has an Assistant link that opens the monitor', async () => {
    await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
    const user = userEvent.setup();
    renderApp('/admin/schools');

    await user.click(await screen.findByRole('link', { name: 'Assistant' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Assistant' })).toBeVisible();
  });
});
