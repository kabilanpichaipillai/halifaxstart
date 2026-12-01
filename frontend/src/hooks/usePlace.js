import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, placesApi } from '../api';
import { NOT_FOUND } from '../api/statusCodes';

/** #57: one Place for the place page. status: 'loading' | 'ready' | 'not_found' | 'error'. */
export function usePlace(id) {
  const [state, setState] = useState({ status: 'loading', place: null });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setState({ status: 'loading', place: null });
    try {
      const place = await placesApi.getPlace(id);
      if (request === latest.current) setState({ status: 'ready', place });
    } catch (error) {
      if (request !== latest.current) return;
      const missing = error instanceof ApiError && error.status === NOT_FOUND;
      setState({ status: missing ? 'not_found' : 'error', place: null });
    }
  }, [id]);

  useEffect(() => {
    load();
    return () => {
      // Ignore an answer that arrives after leaving the page.
      latest.current += 1;
    };
  }, [load]);

  return { ...state, retry: load };
}
