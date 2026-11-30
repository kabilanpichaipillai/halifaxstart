import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AdminSearch, AdminStats, OptionsFilter, StatusFilter } from './ListParts';

// #179: the list-page pieces the admin pages share.
describe('admin list parts', () => {
  it('shows each stat card with its label, value and hint', () => {
    render(<AdminStats stats={[{ key: 'a', icon: null, tone: 'info', label: 'Total', value: '5', hint: 'All of them' }]} />);

    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('All of them')).toBeInTheDocument();
  });

  it('passes what is typed in the search box on as text', async () => {
    const onChange = vi.fn();
    render(<AdminSearch label="Search tasks" value="" onChange={onChange} />);

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search tasks' }), 'b');

    expect(screen.getByPlaceholderText('Search tasks')).toBeInTheDocument();
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('offers an "all" option only when given one', () => {
    const options = [{ value: 'x', label: 'X' }];
    const { rerender } = render(<OptionsFilter label="Type" value="" onChange={() => {}} options={options} allLabel="All types" />);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['All types', 'X']);

    rerender(<OptionsFilter label="Type" value="x" onChange={() => {}} options={options} />);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['X']);
  });

  it('offers the three statuses', async () => {
    const onChange = vi.fn();
    render(<StatusFilter value="all" onChange={onChange} />);

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Turned off only');

    expect(onChange).toHaveBeenCalledWith('off');
  });
});
