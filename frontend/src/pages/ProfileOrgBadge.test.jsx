import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ProfilePage from './ProfilePage';

const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => auth.value }));

function renderProfile(user) {
  auth.value = { user, logOut: vi.fn() };
  render(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  );
}

// #114 AC5: a student who signed up through an organisation invite sees an "Org" badge.
describe('Profile page Org badge', () => {
  it('shows the badge and the organisation for an invited student', () => {
    renderProfile({ email: 'a@dal.ca', organisationName: 'Dalhousie Student Union' });

    expect(screen.getByText('Org')).toBeInTheDocument();
    expect(screen.getByText(/Dalhousie Student Union/)).toBeInTheDocument();
  });

  it('shows no badge for a student who did not join through an invite', () => {
    renderProfile({ email: 'a@dal.ca' });

    expect(screen.queryByText('Org')).toBeNull();
  });
});
