/*
 * #23/#24 guide engine rules, shared by the mock API (which enforces them like the server does,
 * backend/app/services/guide_flow.py) and the guide page. Answers are keyed by question step id,
 * e.g. { 'study-permit': 'yes', method: 'online' }.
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
 * PAUSED, or FINISH (an answer with `finish`, or a `finish` screen such as the SIN guide's
 * confirmation, #24). null while the step's question is unanswered, or after the last step.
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
  } else if (step.finish) {
    return FINISH;
  }
  return guide.steps[index + 1]?.id ?? null;
}

/**
 * #24: what a step shows for these answers. A step with `variesBy` takes the variant for that
 * question's answer (online or in person) over its own content, so going Back and changing the
 * answer changes the step. The API sends a variant's unset fields as null; those keep the step's.
 */
export function stepFor(step, answers) {
  const { variesBy, variants, ...own } = step;
  const variant = variants?.[answers[variesBy]] ?? {};
  const set = Object.entries(variant).filter(([, value]) => value !== null && value !== undefined);
  return { ...own, ...Object.fromEntries(set) };
}

/**
 * #23: whether Next is open on this step. A question needs an answer. A checklist is a reminder
 * unless its content sets `requireAll`, then every document must be ticked (the SIN guide keeps
 * it a reminder, #24). Info and link-out steps always continue: opening the link counts as done.
 */
export function canContinue(step, answers, task) {
  if (step.type === 'question') return Boolean(answers[step.id]);
  if (step.type === 'checklist' && step.requireAll) {
    return task.required_documents.every((document) => task.ticked_documents.includes(document));
  }
  return true;
}

/**
 * The step ids these answers lead through, from the first step: it follows each answer's jump
 * (goTo, #23a AC2) and stops at an unanswered question, a pause, the finish or the last step. A
 * jump back to a step already on the path ends it, so a looping answer can't hang.
 */
export function path(guide, answers) {
  const visited = [];
  let stepId = guide.steps[0]?.id ?? null;
  while (stepId !== null && !visited.includes(stepId) && indexOf(guide, stepId) !== -1) {
    visited.push(stepId);
    const following = nextStep(guide, stepId, answers);
    stepId = following === PAUSED || following === FINISH ? null : following;
  }
  return visited;
}

/**
 * Back: the step the student came from on their path, so a jump goes back to the question that
 * made it (#23a). A step off the path (answers changed since) falls back to the one above it.
 */
export function previousStep(guide, stepId, answers = {}) {
  const route = path(guide, answers);
  const position = route.indexOf(stepId);
  if (position !== -1) return route[position - 1] ?? null;
  return guide.steps[indexOf(guide, stepId) - 1]?.id ?? null;
}

/**
 * Whether these answers lead to `stepId`. This keeps "no study permit" away from the application
 * step (#24), and lets a jump skip the questions it passes over (#23a).
 */
export function canReach(guide, stepId, answers) {
  return path(guide, answers).includes(stepId);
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
