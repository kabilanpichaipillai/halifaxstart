import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, checklistApi } from '../api';
import { NOT_FOUND } from '../api/statusCodes';

/**
 * #55: one task's visit pack. status: 'loading' | 'ready' | 'not_found' | 'error'.
 * `updatePack` changes the loaded pack in place (document ticks).
 */
export function useVisitPack(taskId) {
  const [state, setState] = useState({ status: 'loading', pack: null });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setState({ status: 'loading', pack: null });
    try {
      const pack = await checklistApi.getVisitPack(Number(taskId));
      if (request === latest.current) setState({ status: 'ready', pack });
    } catch (error) {
      if (request !== latest.current) return;
      const missing = error instanceof ApiError && error.status === NOT_FOUND;
      setState({ status: missing ? 'not_found' : 'error', pack: null });
    }
  }, [taskId]);

  useEffect(() => {
    load();
    return () => {
      // Ignore an answer that arrives after leaving the page.
      latest.current += 1;
    };
  }, [load]);

  const updatePack = useCallback((change) => {
    setState((current) => ({ ...current, pack: change(current.pack) }));
  }, []);

  return { ...state, retry: load, updatePack };
}
