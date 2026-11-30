import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loadInto, useAdminForm, useInstantAction } from './useAdminForm';

// #179: the state and loading the admin add/edit pages share.
describe('useAdminForm', () => {
  it('starts from the empty form, loading unless told otherwise', () => {
    expect(renderHook(() => useAdminForm({ name: '' })).result.current).toMatchObject({
      form: { name: '' },
      loading: true,
      notFound: false,
      errors: {},
      formError: '',
      saving: false,
    });
    expect(renderHook(() => useAdminForm({}, false)).result.current.loading).toBe(false);
  });

  it('sets one field and keeps the others', () => {
    const { result } = renderHook(() => useAdminForm({ name: '', city: 'Halifax' }));

    act(() => result.current.setField('name', 'Dal'));

    expect(result.current.form).toEqual({ name: 'Dal', city: 'Halifax' });
  });
});

describe('loadInto', () => {
  it('applies the result, then is done', async () => {
    const calls = [];
    loadInto(Promise.resolve(5), {
      apply: (value) => calls.push(`apply ${value}`),
      fail: () => calls.push('fail'),
      done: () => calls.push('done'),
    });

    await vi.waitFor(() => expect(calls).toEqual(['apply 5', 'done']));
  });

  it('fails when loading fails, then is done', async () => {
    const calls = [];
    loadInto(Promise.reject(new Error('down')), {
      apply: () => calls.push('apply'),
      fail: () => calls.push('fail'),
      done: () => calls.push('done'),
    });

    await vi.waitFor(() => expect(calls).toEqual(['fail', 'done']));
  });

  it('does nothing once cleaned up', async () => {
    const calls = [];
    const cleanup = loadInto(Promise.resolve(5), {
      apply: () => calls.push('apply'),
      fail: () => calls.push('fail'),
      done: () => calls.push('done'),
    });
    cleanup();

    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(calls).toEqual([]);
  });
});

describe('useInstantAction', () => {
  it('hands the saved record on and is not busy afterwards', async () => {
    const apply = vi.fn();
    const { result } = renderHook(() => useInstantAction(apply, 'Could not change it.'));

    await act(() => result.current.run(async () => ({ id: 1, is_active: false })));

    expect(apply).toHaveBeenCalledWith({ id: 1, is_active: false });
    expect(result.current).toMatchObject({ busy: false, error: '' });
  });

  it("shows the server's message, or the fallback when it gives none", async () => {
    const { result } = renderHook(() => useInstantAction(vi.fn(), 'Could not change it.'));

    await act(() => result.current.run(async () => Promise.reject(new Error('Already off'))));
    expect(result.current).toMatchObject({ busy: false, error: 'Already off' });

    await act(() => result.current.run(async () => Promise.reject(new Error(''))));
    expect(result.current.error).toBe('Could not change it.');
  });
});
