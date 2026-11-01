/*
 * #23/#24 guide engine rules, shared by the mock API (which enforces them like the server will)
 * and the guide page. Answers are keyed by question step id, e.g. { 'study-permit': 'yes' }.
 */

/** nextStep's result when the answer stops the guide (e.g. no study permit). */
export const PAUSED = 'paused';
/** nextStep's result when the answer completes the guide (e.g. "Yes, I submitted it"). */
export const FINISH = 'finish';

const indexOf = (guide, stepId) => guide.steps.findIndex((step) => step.id === stepId);

const chosenOption = (step, answers) =>
  step.options?.find((option) => option.value === answers[step.id]);

/**
 * The step after `stepId`: the next one in order, another step the answer sends the student to,
 * PAUSED or FINISH. null while the step's question is unanswered, or after the last step.
 */
export function nextStep(guide, stepId, answers) {
  const index = indexOf(guide, stepId);
  const step = guide.steps[index];
  if (!step) return null;
  if (step.type === 'question') {
    const option = chosenOption(step, answers);
    if (!option) return null;
    if (option.pause) return PAUSED;
    if (option.finish) return FINISH;
    if (option.goTo) return option.goTo;
  }
  return guide.steps[index + 1]?.id ?? null;
}

export function previousStep(guide, stepId) {
  return guide.steps[indexOf(guide, stepId) - 1]?.id ?? null;
}

/**
 * Whether these answers lead to `stepId`: every question before it is answered, and with a choice
 * that moves on. This is what keeps "no study permit" away from the application step.
 */
export function canReach(guide, stepId, answers) {
  const target = indexOf(guide, stepId);
  if (target === -1) return false;
  return guide.steps.slice(0, target).every((step) => {
    const next = nextStep(guide, step.id, answers);
    return next !== null && next !== PAUSED;
  });
}

/** Whether the answers reach the last step and finish there. */
export function canFinish(guide, answers) {
  const last = guide.steps.at(-1).id;
  return canReach(guide, last, answers) && nextStep(guide, last, answers) === FINISH;
}

/** Answers may only name the guide's questions and pick one of their options. */
export function validAnswers(guide, answers) {
  return Object.entries(answers).every(([stepId, value]) => {
    const step = guide.steps.find((item) => item.id === stepId);
    return step?.type === 'question' && step.options.some((option) => option.value === value);
  });
}
