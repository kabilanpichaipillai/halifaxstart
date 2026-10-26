import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Loader from './Loader';

describe('Loader', () => {
  it.each([
    [undefined, 'Loading…'],
    ['Loading your checklist…', 'Loading your checklist…'],
  ])('announces %s as the status text', (label, expected) => {
    render(<Loader label={label} />);

    expect(screen.getByRole('status')).toHaveTextContent(expected);
  });

  it('keeps the animated mark out of the accessibility tree', () => {
    render(<Loader />);

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
