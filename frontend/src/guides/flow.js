/*
 * #23/#24 guide engine rules, shared by the mock API (which enforces them like the server will)
 * and the guide page. Answers are keyed by question step id, e.g. { 'study-permit': 'yes' }.
 */

/** nextStep's result when the answer stops the guide (e.g. no study permit). */
export const PAUSED = 'paused';

const indexOf = (guide, stepId) => guide.steps.findIndex((step) => step.id === stepId);

const chosenOption = (step, answers) =>
  step.options?.find((option) => option.value === answers[step.id]);

/** The step after `stepId`, PAUSED, or null while its question is unanswered or at the end. */
export function nextStep(guide, stepId, answers) {
  const index = indexOf(guide, stepId);
  const step = guide.steps[index];
  if (!step) return null;
  if (step.type === 'question') {
    const option = chosenOption(step, answers);
    if (!option) return null;
    if (option.pause) return PAUSED;
  }
  return guide.steps[index + 1]?.id ?? null;
}

export function previousStep(guide, stepId) {
  return guide.steps[indexOf(guide, stepId) - 1]?.id ?? null;
}

/**
 * Whether these answers lead to `stepId`: every question before it is answered with a choice that
 * doesn't pause the guide. This is what keeps "no study permit" away from the application step.
 */
export function canReach(guide, stepId, answers) {
  const target = indexOf(guide, stepId);
  if (target === -1) return false;
  return guide.steps.slice(0, target).every((step) => {
    const next = nextStep(guide, step.id, answers);
    return next !== null && next !== PAUSED;
  });
}

/** Answers may only name the guide's questions and pick one of their options. */
export function validAnswers(guide, answers) {
  return Object.entries(answers).every(([stepId, value]) => {
    const step = guide.steps.find((item) => item.id === stepId);
    return step?.type === 'question' && step.options.some((option) => option.value === value);
  });
}

/** A checklist step's items for these answers (some only apply to one path). */
export function visibleItems(step, answers) {
  return step.items.filter(
    (item) =>
      !item.when || Object.entries(item.when).every(([key, value]) => answers[key] === value),
  );
}

/** A link-out step's content for the chosen answer, e.g. the online or in-person version. */
export function stepVariant(step, answers) {
  return step.variants ? step.variants[answers[step.variantOf]] : step;
}
