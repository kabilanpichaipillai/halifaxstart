import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import NotAllowedPage from './NotAllowedPage';

describe('Not allowed page', () => {
  it('tells a student the area is for admins and links back to the checklist', () => {
    render(
      <MemoryRouter>
        <NotAllowedPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /don.t have access/i })).toBeTruthy();
    const link = screen.getByRole('link', { name: /back to my checklist/i });
    expect(link.getAttribute('href')).toBe('/checklist');
  });
});