import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import CountryCombobox, { matchCountries } from './CountryCombobox';

function Harness({ onChange, initial = '' }) {
  const [value, setValue] = useState(initial);
  return (
    <CountryCombobox
      id="country"
      label="Home country"
      value={value}
      onChange={(code) => {
        setValue(code);
        onChange(code);
      }}
    />
  );
}

const names = (query) => matchCountries(query).map((country) => country.name);

describe('matchCountries', () => {
  it('matches the start of the name, as in the wireframe', () => {
    expect(names('Ni')).toEqual(['Nicaragua', 'Niger', 'Nigeria', 'Niue']);
  });

  it('also matches later words, and ignores case and accents', () => {
    expect(names('korea')).toEqual(['North Korea', 'South Korea']);
    expect(names('cote')).toEqual(["Côte d'Ivoire"]);
  });

  it('includes Canada for domestic students', () => {
    expect(names('can')).toContain('Canada');
  });

  it('returns nothing for an empty query', () => {
    expect(matchCountries('  ')).toEqual([]);
  });
});

describe('CountryCombobox', () => {
  it('shows matches while typing and picks one with a click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.type(screen.getByRole('combobox', { name: 'Home country' }), 'Ni');
    const options = screen.getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Nicaragua',
      'Niger',
      'Nigeria',
      'Niue',
    ]);

    await user.click(screen.getByRole('option', { name: 'Nigeria' }));
    expect(onChange).toHaveBeenLastCalledWith('NG');
    expect(screen.getByRole('combobox')).toHaveValue('Nigeria');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('picks with the arrow keys and Enter', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.type(screen.getByRole('combobox'), 'Ni');
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onChange).toHaveBeenLastCalledWith('NE');
    expect(screen.getByRole('combobox')).toHaveValue('Niger');
  });

  it('clears the pick when the text is changed, so a typo is never saved', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} initial="CA" />);

    expect(screen.getByRole('combobox')).toHaveValue('Canada');
    await user.type(screen.getByRole('combobox'), 'x');
    expect(onChange).toHaveBeenLastCalledWith('');
  });

  it('accepts a fully typed country name when leaving the field', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.type(screen.getByRole('combobox'), 'india');
    await user.tab();

    expect(onChange).toHaveBeenLastCalledWith('IN');
    expect(screen.getByRole('combobox')).toHaveValue('India');
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    render(<Harness onChange={vi.fn()} />);

    await user.type(screen.getByRole('combobox'), 'Atlantis');
    expect(screen.getByRole('status')).toHaveTextContent('No countries match “Atlantis”.');
  });
});

// #180: the rest of the keyboard, pinned before handleKeyDown is split up.
describe('CountryCombobox keyboard', () => {
  const active = () => screen.getAllByRole('option').find((option) => option.getAttribute('aria-selected') === 'true');

  it('stops at the last match going down and the first going up', async () => {
    const user = userEvent.setup();
    render(<Harness onChange={vi.fn()} />);

    await user.type(screen.getByRole('combobox'), 'Ni');
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(active()).toHaveTextContent('Niue');
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(active()).toHaveTextContent('Nicaragua');
  });

  it('closes on Escape, keeping the text, and ArrowDown opens it again on the first match', async () => {
    const user = userEvent.setup();
    const seen = [];
    render(
      <div onKeyDown={(event) => seen.push(`${event.key} ${event.defaultPrevented}`)}>
        <Harness onChange={vi.fn()} />
      </div>,
    );

    await user.type(screen.getByRole('combobox'), 'Ni');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox')).toHaveValue('Ni');
    await user.keyboard('{Escape}{ArrowDown}');
    expect(active()).toHaveTextContent('Nicaragua');
    expect(seen.filter((entry) => /^(Escape|ArrowDown) /.test(entry))).toEqual([
      'Escape true',
      'Escape false',
      'ArrowDown true',
    ]);
  });

  it('lets Enter submit the form when no country is highlighted', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Harness onChange={vi.fn()} />
        <button type="submit">Save</button>
      </form>,
    );

    await user.type(screen.getByRole('combobox'), 'Atlantis{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
