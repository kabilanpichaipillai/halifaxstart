// #13: five onboarding questions, one per screen, in this order. `slug` is the URL segment
// (/onboarding/school …); `isAnswered` says whether the student may move past the question.
export const STEPS = [
  { slug: 'school', isAnswered: (answers) => Boolean(answers.school_id) },
  // Optional: Skip moves on without saving anything.
  { slug: 'program', optional: true, isAnswered: () => true },
  { slug: 'arrival', isAnswered: (answers) => Boolean(answers.arrival_date) },
  { slug: 'country', isAnswered: (answers) => Boolean(answers.home_country) },
  { slug: 'international', isAnswered: (answers) => typeof answers.is_international === 'boolean' },
];

export const EMPTY_ANSWERS = {
  school_id: '',
  program: '',
  arrival_date: '',
  home_country: '',
  is_international: null,
};

export function stepIndex(slug) {
  return STEPS.findIndex((step) => step.slug === slug);
}

/** Index of the first required question without an answer, or STEPS.length if there is none. */
export function firstUnansweredIndex(answers) {
  const index = STEPS.findIndex((step) => !step.isAnswered(answers));
  return index === -1 ? STEPS.length : index;
}

/**
 * Where a returning student lands: the question after the last one they clicked Next on, but never
 * past a required question that still has no answer.
 */
export function resumeIndex({ answers, current_step: currentStep }) {
  const saved = Math.max(stepIndex(currentStep), 0);
  return Math.min(saved, firstUnansweredIndex(answers), STEPS.length - 1);
}
