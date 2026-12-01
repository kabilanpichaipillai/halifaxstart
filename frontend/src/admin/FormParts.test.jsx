import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AdminTextField, LabelledInput, SaveActions, SaveCancel, SchoolChecks, toggle } from './FormParts';

const ROUTER_FUTURE_FLAGS = { v7_startTransition: true, v7_relativeSplatPath: true };

// #179: the form pieces the admin form pages share.
describe('admin form parts', () => {
  it.each([
    [[1, 2], 3, [1, 2, 3]],
    [[1, 2], 2, [1]],
    [[], 1, [1]],
  ])('toggle(%j, %s) is %j', (list, value, expected) => {
    expect(toggle(list, value)).toEqual(expected);
  });

  it('ties the hint and the error to the input', () => {
    const field = { name: 'phone', label: 'Phone', hint: 'With the area code' };
    render(<AdminTextField idPrefix="place" field={field} value="" error="Enter a phone." onChange={() => {}} />);

    const input = screen.getByLabelText('Phone');
    expect(input).toHaveAttribute('id', 'place-phone');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'place-phone-error place-phone-hint');
  });

  it('passes the field name and the new text on', async () => {
    const onChange = vi.fn();
    render(<AdminTextField idPrefix="c" field={{ name: 'city', label: 'City' }} value="" onChange={onChange} />);

    await userEvent.type(screen.getByLabelText('City'), 'H');

    expect(onChange).toHaveBeenCalledWith('city', 'H');
    expect(screen.getByLabelText('City')).not.toHaveAttribute('aria-describedby');
  });

  it('offers Save & mark verified only on a saved record', () => {
    const { rerender } = render(
      <MemoryRouter future={ROUTER_FUTURE_FLAGS}>
        <SaveActions busy={false} isNew onVerify={() => {}} cancelTo="/admin/places" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: 'Save & mark verified' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/admin/places');

    rerender(
      <MemoryRouter future={ROUTER_FUTURE_FLAGS}>
        <SaveActions busy isNew={false} onVerify={() => {}} cancelTo="/admin/places" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Save & mark verified' })).toBeDisabled();
  });

  it('ticks and unticks schools', async () => {
    const onChange = vi.fn();
    const schools = [
      { id: 1, name: 'Dal' },
      { id: 2, name: 'SMU' },
    ];
    render(<SchoolChecks schools={schools} selected={[1]} onChange={onChange} hint="Leave all unticked." />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'SMU' }));
    expect(onChange).toHaveBeenLastCalledWith([1, 2]);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dal' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('shows a labelled input with its error, and passes the text on', async () => {
    const onChange = vi.fn();
    render(<LabelledInput label="City" value="" error="Enter a city." onChange={onChange} />);

    // The error sits inside the label (as the forms had it), so it is part of the input's name.
    await userEvent.type(screen.getByRole('textbox', { name: /^City/ }), 'H');

    expect(onChange).toHaveBeenCalledWith('H');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a city.');
  });

  it('shows Save, or Saving… and disabled while saving, with the error above it', () => {
    const { rerender } = render(
      <MemoryRouter future={ROUTER_FUTURE_FLAGS}>
        <SaveCancel saving={false} error="" cancelTo="/admin/schools" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/admin/schools');

    rerender(
      <MemoryRouter future={ROUTER_FUTURE_FLAGS}>
        <SaveCancel saving error="Could not save." cancelTo="/admin/schools" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save.');
  });
});
