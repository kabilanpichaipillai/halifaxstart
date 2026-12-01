import { useState } from 'react';

/*
 * #179: the state each admin add/edit page kept with its own copy of the same useState lines: the
 * form values, loading / not found, field errors, the form-wide error and saving.
 */
export function useAdminForm(empty, initiallyLoading = true) {
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(initiallyLoading);
  const [notFound, setNotFound] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }));
  }

  return {
    form,
    setForm,
    setField,
    loading,
    setLoading,
    notFound,
    setNotFound,
    errors,
    setErrors,
    formError,
    setFormError,
    saving,
    setSaving,
  };
}

/**
 * For a useEffect that loads a page's data: apply(result) once promise resolves, fail() if it (or
 * apply) fails, then done(); none of them after the page has gone. Returns the effect's cleanup.
 */
export function loadInto(promise, { apply, fail, done }) {
  let cancelled = false;
  promise
    .then((result) => {
      if (!cancelled) apply(result);
    })
    .catch(() => {
      if (!cancelled) fail();
    })
    .finally(() => {
      if (!cancelled) done();
    });
  return () => {
    cancelled = true;
  };
}

/**
 * For a button that saves straight away (turn on or off, mark verified): run(action) awaits action(),
 * hands the saved record to apply, and keeps busy and the error message (failMessage if the server
 * gives none) for the page to show.
 */
export function useInstantAction(apply, failMessage) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action) {
    setError('');
    setBusy(true);
    try {
      apply(await action());
    } catch (err) {
      setError(err.message || failMessage);
    } finally {
      setBusy(false);
    }
  }

  return { error, busy, run };
}
