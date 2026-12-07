import { useEffect, useRef, useState } from 'react';
import { checklistApi } from '../api';
import { STATUS_LABELS } from '../checklist/rules';

/*
 * #180: the task page's status changes (#21) and document ticks, moved out of TaskPage so the page is
 * a short list of its sections. Behaviour as before.
 */

const titles = (tasks) => tasks.map((item) => item.title).join(', ');

/**
 * The status selector, Mark done and Undo. statusMessage is { kind: 'success' | 'warning' | 'error',
 * text, unlocked?, undo? } under the selector, or null; undoButton gets focus when Mark done hides.
 */
export function useTaskStatus(task, updateTask) {
  const [statusMessage, setStatusMessage] = useState(null);
  // Only the newest change may show its result, if the student clicks quickly.
  const latestChange = useRef(0);
  const undoButton = useRef(null);

  // Mark done hides itself, so keyboard focus moves to Undo instead of being lost.
  useEffect(() => {
    if (statusMessage?.undo) undoButton.current?.focus();
  }, [statusMessage]);

  // Shows `next` at once and saves it; puts the old status back if saving fails. Returns the
  // server's answer, or null when it failed or a newer change has overtaken it.
  async function saveStatus(next) {
    const previous = task.status;
    const change = ++latestChange.current;
    updateTask((current) => ({ ...current, status: next }));
    setStatusMessage(null);
    let result;
    try {
      result = await checklistApi.updateTaskStatus(task.id, next);
    } catch {
      if (change !== latestChange.current) return null;
      updateTask((current) => ({ ...current, status: previous }));
      setStatusMessage({ kind: 'error', text: "We couldn't save that. Please try again." });
      return null;
    }
    return change === latestChange.current ? result : null;
  }

  // #20: allowed, but gently say what is still unfinished.
  const unfinishedNames = () => task.blocked_by.map((blocker) => blocker.title).join(', ');

  async function changeStatus(next) {
    if (!(await saveStatus(next))) return;
    setStatusMessage(
      task.locked && next !== 'not_started'
        ? { kind: 'warning', text: `Saved. You haven't finished ${unfinishedNames()} yet.` }
        : { kind: 'success', text: `Status saved: ${STATUS_LABELS[next]}.` },
    );
  }

  // Wireframe p. 23: Mark done shows a short message with Undo.
  async function markDone() {
    const previous = task.status;
    const result = await saveStatus('done');
    if (!result) return;
    const unlocked = result.unlocked ?? [];
    const parts = ['Marked as done.'];
    if (task.locked) parts.push(`You haven't finished ${unfinishedNames()} yet.`);
    setStatusMessage({
      kind: task.locked ? 'warning' : 'success',
      text: parts.join(' '),
      // #61: shown after the text as "Unlocked: <links>." so each task opens from here.
      unlocked,
      undo: { previous, unlocked },
    });
  }

  // Undo puts the status back; locks follow from the statuses, so whatever Mark done unlocked is
  // locked again.
  async function undoMarkDone({ previous, unlocked }) {
    if (!(await saveStatus(previous))) return;
    const parts = [`Undone. Status is back to ${STATUS_LABELS[previous]}.`];
    if (unlocked.length) parts.push(`Locked again: ${titles(unlocked)}.`);
    setStatusMessage({ kind: 'success', text: parts.join(' ') });
  }

  return { statusMessage, undoButton, changeStatus, markDone, undoMarkDone };
}

/** Ticking a required document: shown at once, saved, and only that tick undone if saving fails. */
export function useDocumentTicks(task, updateTask) {
  const [tickError, setTickError] = useState(false);

  function setTicked(document, ticked) {
    updateTask((current) => {
      const others = (current.ticked_documents ?? []).filter((name) => name !== document);
      return { ...current, ticked_documents: ticked ? [...others, document] : others };
    });
  }

  async function toggleDocument(document, ticked) {
    setTicked(document, ticked);
    setTickError(false);
    try {
      await checklistApi.setDocumentTick(task.id, document, ticked);
    } catch {
      // Only this document goes back, so other ticks still on their way are kept.
      setTicked(document, !ticked);
      setTickError(true);
    }
  }

  return { tickError, toggleDocument };
}
