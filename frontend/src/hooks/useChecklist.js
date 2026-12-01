import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, checklistApi } from '../api';
import { CONFLICT } from '../api/statusCodes';

function sameTask(a, b) {
  return a.id === b.id && a.is_personal === b.is_personal;
}

// An answer that arrives after leaving the page, or while a change is still saving, is dropped.
const outdated = (mounted, pending) => !mounted.current || pending.current !== 0;

// 409: the student hasn't finished onboarding, so there is no checklist yet.
const loadFailure = (error) =>
  error instanceof ApiError && error.status === CONFLICT ? 'needs_onboarding' : 'error';

// #20: ticking a locked task is allowed, but the notice says what is still unfinished.
function lockedNotice(task, status) {
  if (status !== 'done' || !task.locked) return null;
  const names = task.blocked_by.map((blocker) => blocker.title).join(', ');
  return { kind: 'info', text: `Marked as done. You haven't finished ${names} yet.` };
}

// Saves the status; a library task's answer lists what it unlocked (#61), a personal task's has none.
async function saveStatus(task, status) {
  if (!task.is_personal) return checklistApi.updateTaskStatus(task.id, status);
  await checklistApi.updatePersonalTaskStatus(task.id, status);
  return undefined;
}

// #61: the toast after a change that unlocked tasks, or null. The server lists what the change
// unlocked (empty on undo and for personal tasks).
function unlockedStep(task, result) {
  const unlocked = result?.unlocked ?? [];
  return unlocked.length ? { finished: task.title, unlocked } : null;
}

function taskKey(task) {
  return `${task.is_personal ? 'personal' : 'task'}-${task.id}`;
}

/**
 * #17: loads the signed-in student's checklist and changes task statuses.
 * status: 'loading' | 'ready' | 'needs_onboarding' (409) | 'error'.
 * A change shows straight away (so the progress bar moves instantly), is saved, and the list is
 * then reloaded because finishing a task can unlock others (#20). If saving fails it is undone.
 */
export function useChecklist() {
  const [state, setState] = useState({ status: 'loading', tasks: [], displayName: null });
  // { kind: 'info' | 'error', text } shown under the header, or null.
  const [notice, setNotice] = useState(null);
  // #61: { finished, unlocked: [{ id, title }] } after a tick that unlocked tasks, or null.
  const [nextStep, setNextStep] = useState(null);
  const mounted = useRef(true);
  // Changes still being saved: a reload that finishes meanwhile would show their old status.
  const pending = useRef(0);
  // Status each task had before it was ticked, so unticking puts it back (e.g. In progress).
  const beforeDone = useRef(new Map());

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await checklistApi.getChecklist();
      if (outdated(mounted, pending)) return;
      setState({ status: 'ready', tasks: data.tasks, displayName: data.display_name });
    } catch (error) {
      if (outdated(mounted, pending)) return;
      const status = loadFailure(error);
      // A failed refresh keeps the list on screen; only a failed first load shows the error.
      setState((previous) => (previous.status === 'ready' ? previous : { ...previous, status }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, status: 'loading' }));
    load();
  }, [load]);

  const applyStatus = useCallback((task, status) => {
    setState((previous) => ({
      ...previous,
      tasks: previous.tasks.map((item) => (sameTask(item, task) ? { ...item, status } : item)),
    }));
  }, []);

  const setTaskStatus = useCallback(
    async (task, status) => {
      const previous = task.status;
      pending.current += 1;
      applyStatus(task, status);
      setNotice(lockedNotice(task, status));
      // #61: an untick (undo) re-locks what was unlocked, so its toast would point at locked tasks.
      if (status !== 'done') setNextStep(null);

      let result;
      try {
        result = await saveStatus(task, status);
      } catch {
        pending.current -= 1;
        if (!mounted.current) return;
        applyStatus(task, previous);
        setNotice({ kind: 'error', text: "We couldn't save that change. Please try again." });
        return;
      }
      pending.current -= 1;
      const step = unlockedStep(task, result);
      if (mounted.current && step) setNextStep(step);
      await load();
    },
    [applyStatus, load],
  );

  /** Tick (Done) or untick (back to the status it had before) from the row. */
  const toggleDone = useCallback(
    (task) => {
      const key = taskKey(task);
      if (task.status === 'done') {
        const restored = beforeDone.current.get(key) ?? 'not_started';
        beforeDone.current.delete(key);
        return setTaskStatus(task, restored);
      }
      beforeDone.current.set(key, task.status);
      return setTaskStatus(task, 'done');
    },
    [setTaskStatus],
  );

  /**
   * #21 Add a task: saves it, then shows it straight away (the progress total goes up at once).
   * Errors are left to the caller so the form can stay open with what the student typed.
   */
  const addPersonalTask = useCallback(
    async (values) => {
      const task = await checklistApi.addPersonalTask(values);
      if (!mounted.current) return task;
      setState((previous) => ({ ...previous, tasks: [...previous.tasks, task] }));
      setNotice({ kind: 'success', text: `Added "${task.title}" to your checklist.` });
      load();
      return task;
    },
    [load],
  );

  const dismissNextStep = useCallback(() => setNextStep(null), []);

  return { ...state, notice, retry, toggleDone, addPersonalTask, nextStep, dismissNextStep };
}
