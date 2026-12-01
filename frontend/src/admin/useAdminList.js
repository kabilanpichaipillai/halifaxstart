import { useEffect, useState } from 'react';
import { loadInto } from './useAdminForm';

/**
 * #180: the data an admin list page shows, loaded once: load() is a module-level function that calls
 * the API, failMessage what the page says if it fails. Each list page had its own copy of this.
 */
export function useAdminList(load, failMessage, initial = []) {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(
    () =>
      loadInto(load(), {
        apply: setData,
        fail: () => setError(failMessage),
        done: () => setLoading(false),
      }),
    [load, failMessage],
  );

  return { data, loading, error, ready: !loading && !error };
}
