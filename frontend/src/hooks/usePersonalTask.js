import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, checklistApi } from '../api';
import { CONFLICT, NOT_FOUND } from '../api/statusCodes';

// Module-level so they stay the same function between renders.
const fetchPersonalTask = (id) => checklistApi.getPersonalTask(id);
const fetchTask = (id) => checklistApi.getTask(id);

/**
 * #21: loads one of the signed-in student's personal tasks.
 * status: 'loading' | 'ready' | 'not_found' (404, or the id in the link isn't a number) | 'error'.
 */
export function usePersonalTask(rawId) {
  return useTaskById(rawId, fetchPersonalTask);
}

/**
 * #18: loads a library task's page. Same statuses; 'not_found' also covers a task that doesn't
 * apply to the student (404) and a student who hasn't finished onboarding (409, no checklist yet).
 */
export function useTask(rawId) {
  return useTaskById(rawId, fetchTask);
}

// 404, or 409 before onboarding is finished: the page says the task isn't there.
const isMissing = (error) => error instanceof ApiError && (error.status === NOT_FOUND || error.status === CONFLICT);

function useTaskById(rawId, fetchById) {
  const id = /^\d+$/.test(rawId ?? '') ? Number(rawId) : null;
  const [state, setState] = useState({ status: id === null ? 'not_found' : 'loading', task: null });
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (id === null) {
      setState({ status: 'not_found', task: null });
      return;
    }
    const request = ++latest.current;
    setState((previous) => ({ ...previous, status: 'loading' }));
    try {
      const task = await fetchById(id);
      if (request === latest.current) setState({ status: 'ready', task });
    } catch (error) {
      if (request !== latest.current) return;
      setState({ status: isMissing(error) ? 'not_found' : 'error', task: null });
    }
  }, [id, fetchById]);

  useEffect(() => {
    load();
    return () => {
      // Ignore an answer that arrives after leaving the page.
      latest.current += 1;
    };
  }, [load]);

  // Changes the loaded task on screen, e.g. right after the student picks a new status.
  const updateTask = useCallback((change) => {
    setState((previous) => (previous.task ? { ...previous, task: change(previous.task) } : previous));
  }, []);

  return { ...state, retry: load, updateTask };
}
