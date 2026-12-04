// #181: the task statuses and what counts as finished. The checklist screens and the mock API both
// need them, so they live in src/utils, which imports nothing else of ours; src/api then does not
// depend on src/checklist.

export const STATUSES = ['not_started', 'in_progress', 'applied', 'done'];

/** #20: Done and Applied both count as finished, so they unlock the tasks that depend on them. */
export function isFinished(status) {
  return status === 'done' || status === 'applied';
}
