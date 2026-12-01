
// Saved answer values stay short: they are keys in the student's saved answers.
const MAX_ANSWER_VALUE_LENGTH = 50;
/*
 * #110/#23b (A9): the guide step editor's form, its checks, and the payload it saves. The payload
 * is the guides.json shape the student guide player reads, so an admin's guide plays without new
 * code (AC5). The checks mirror the backend's (backend/app/services/guide_content.py), so the
 * form says what to fix before saving; checkGuidePayload is the server's copy the mock uses.
 *
 * The editor shows only what admins edit. Everything else on a step or answer (SIN's per-answer
 * wording `variesBy`/`variants`, `showsPlace`, a pause's link and task) rides along in `extra`
 * and is saved back unchanged.
 */

export const STEP_TYPES = [
  { value: 'info', label: 'Info' },
  { value: 'question', label: 'Question' },
  { value: 'checklist', label: 'Checklist' },
  { value: 'link_out', label: 'Link out' },
];
export const MAX_STEPS = 30;
export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 6;

const URL_PATTERN = /^https?:\/\/\S+$/;
const STEP_KEYS = [
  'id',
  'type',
  'title',
  'body',
  'source',
  'options',
  'items',
  'link',
  'finish',
  'requireAll',
];
const OPTION_KEYS = ['value', 'label', 'goTo', 'pause'];
const PAUSE_KEYS = ['title', 'body'];
const GUIDE_TEXT_FIELDS = ['title', 'back_label', 'finished_message', 'finished_title'];

const omit = (object, keys) =>
  Object.fromEntries(Object.entries(object ?? {}).filter(([key]) => !keys.includes(key)));

const lines = (text) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const isUrl = (value) => URL_PATTERN.test(value.trim());

/** An answer's saved value from its wording: "Yes, I have it" becomes "yes-i-have-it". */
export function answerValue(label) {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_ANSWER_VALUE_LENGTH);
}

export function emptyOption() {
  return {
    label: '',
    value: '',
    leads: 'next',
    goTo: '',
    pauseTitle: '',
    pauseBody: '',
    extra: {},
    pauseExtra: {},
  };
}

/** A new Info step, with an id no other step in `existingIds` uses. */
export function emptyStep(existingIds) {
  let number = 1;
  while (existingIds.includes(`step-${number}`)) number += 1;
  return {
    id: `step-${number}`,
    type: 'info',
    title: '',
    body: '',
    source: { label: '', url: '', last_verified_at: '' },
    options: [emptyOption(), emptyOption()],
    requireAll: false,
    link: { label: '', url: '' },
    extra: {},
  };
}

export function emptyGuideForm() {
  return {
    task_id: '',
    title: '',
    back_label: '',
    finished_message: '',
    finished_title: '',
    finished_body: '',
    steps: [emptyStep([])],
  };
}

// Where an answer leads: a pause screen, a jump to a step, or the next step.
function leadsOf(option) {
  if (option.pause) return 'pause';
  return option.goTo ? 'goto' : 'next';
}

function optionToForm(option) {
  const pause = option.pause ?? {};
  return {
    label: option.label,
    value: option.value,
    leads: leadsOf(option),
    goTo: option.goTo ?? '',
    pauseTitle: pause.title ?? '',
    pauseBody: (pause.body ?? []).join('\n'),
    extra: omit(option, OPTION_KEYS),
    pauseExtra: omit(option.pause, PAUSE_KEYS),
  };
}

function stepToForm(step) {
  return {
    id: step.id,
    type: step.type,
    title: step.title ?? '',
    body: (step.body ?? []).join('\n'),
    source: { label: '', url: '', last_verified_at: '', ...step.source },
    options: step.options ? step.options.map(optionToForm) : [emptyOption(), emptyOption()],
    requireAll: Boolean(step.requireAll),
    link: { label: '', url: '', ...step.link },
    extra: omit(step, STEP_KEYS),
  };
}

/** A saved guide as the editor's form. */
export function toGuideForm(guide) {
  return {
    task_id: guide.task?.id ? String(guide.task.id) : '',
    title: guide.title,
    back_label: guide.back_label,
    finished_message: guide.finished_message,
    finished_title: guide.finished_title,
    finished_body: (guide.finished_body ?? []).join('\n'),
    steps: guide.steps.map(stepToForm),
  };
}

function optionPayload(option) {
  const out = {
    ...option.extra,
    value: option.value || answerValue(option.label),
    label: option.label.trim(),
  };
  if (option.leads === 'goto') out.goTo = option.goTo;
  if (option.leads === 'pause') {
    out.pause = {
      ...option.pauseExtra,
      title: option.pauseTitle.trim(),
      body: lines(option.pauseBody),
    };
  }
  return out;
}

// What each step type adds to the saved step.
const TYPE_FIELDS = {
  question: (step) => ({ options: step.options.map(optionPayload) }),
  checklist: (step) => (step.requireAll ? { items: 'task_documents', requireAll: true } : { items: 'task_documents' }),
  link_out: (step) =>
    step.link.label || step.link.url ? { link: { label: step.link.label.trim(), url: step.link.url.trim() } } : {},
};

function typeFields(step) {
  const fields = Object.hasOwn(TYPE_FIELDS, step.type) ? TYPE_FIELDS[step.type] : null;
  return fields ? fields(step) : {};
}

function stepPayload(step, isLast) {
  const out = {
    ...step.extra,
    id: step.id,
    type: step.type,
    title: step.title.trim(),
    body: lines(step.body),
    source: {
      label: step.source.label.trim(),
      url: step.source.url.trim(),
      last_verified_at: step.source.last_verified_at,
    },
  };
  Object.assign(out, typeFields(step));
  // The last step has the Finish button (#23a: finishing marks the task Applied or Done).
  if (isLast) out.finish = true;
  return out;
}

/** The form as the API's guide body (without task_id, which only a new guide sends). */
export function toGuidePayload(form) {
  return {
    title: form.title.trim(),
    back_label: form.back_label.trim(),
    finished_message: form.finished_message.trim(),
    finished_title: form.finished_title.trim(),
    finished_body: lines(form.finished_body),
    steps: form.steps.map((step, index) => stepPayload(step, index === form.steps.length - 1)),
  };
}

const answerOf = (option) => option.value || answerValue(option.label);

function jumpProblem(option, step, ids) {
  if (option.leads === 'goto' && (option.goTo === step.id || !ids.includes(option.goTo))) {
    return 'An answer can only jump to another step in this guide.';
  }
  if (option.leads === 'pause' && !option.pauseTitle.trim()) return 'A pause needs a heading.';
  return null;
}

function optionsProblem(step, ids) {
  const { options } = step;
  if (options.length < MIN_ANSWERS || options.length > MAX_ANSWERS) {
    return `A question needs ${MIN_ANSWERS} to ${MAX_ANSWERS} answers.`;
  }
  const values = options.map(answerOf);
  if (values.some((value, i) => !value || !options[i].label.trim())) {
    return 'Every answer needs wording with letters or numbers.';
  }
  if (new Set(values).size !== values.length) return 'Each answer needs different wording.';
  return options.map((option) => jumpProblem(option, step, ids)).find(Boolean) ?? null;
}

const linkComplete = (link) => Boolean(link?.label?.trim()) && isUrl(link?.url ?? '');

// SIN's application step has no link of its own: each variant (online, in person) brings one.
// A step that varies by an earlier answer has its links on the variants instead.
function variantLinksComplete(extra = {}) {
  const variants = Object.values(extra.variants ?? {});
  return Boolean(extra.variesBy) && variants.length > 0 && variants.every((v) => linkComplete(v.link));
}

function hasLink(step) {
  return linkComplete(step.link) || variantLinksComplete(step.extra ?? {});
}

function sourceComplete(source) {
  return Boolean(source.label.trim()) && isUrl(source.url) && Boolean(source.last_verified_at);
}

// A question can't be the last step (that one has Finish), and its answers must be sound.
function questionErrors(step, index, steps, key) {
  if (step.type !== 'question') return {};
  const errors = {};
  if (index === steps.length - 1) {
    errors[key('type')] = 'The last step has the Finish button, so it can’t be a question.';
  }
  const problem = optionsProblem(
    step,
    steps.map((s) => s.id),
  );
  if (problem) errors[key('options')] = problem;
  return errors;
}

function stepErrors(step, index, steps) {
  const errors = {};
  const key = (name) => `step-${index}-${name}`;
  if (!step.title.trim()) errors[key('title')] = 'Give the step a title.';
  if (!sourceComplete(step.source)) {
    errors[key('source')] =
      'Add the source name, a link starting with http:// or https://, and the date it was last checked.';
  }
  Object.assign(errors, questionErrors(step, index, steps, key));
  if (step.type === 'link_out' && !hasLink(step)) {
    errors[key('link')] = 'Add the link text and an address starting with http:// or https://.';
  }
  return errors;
}

/** Field errors by name (`title`, `task_id`, `steps`, `step-<index>-<part>`); empty when valid. */
const isStepCount = (count) => count >= 1 && count <= MAX_STEPS;

export function validateGuide(form, { isNew = false } = {}) {
  const errors = {};
  GUIDE_TEXT_FIELDS.forEach((name) => {
    if (!form[name].trim()) errors[name] = 'Fill this in.';
  });
  if (isNew && !form.task_id) errors.task_id = 'Choose a task.';
  if (!isStepCount(form.steps.length)) errors.steps = `A guide has 1 to ${MAX_STEPS} steps.`;
  form.steps.forEach((step, index) => Object.assign(errors, stepErrors(step, index, form.steps)));
  return errors;
}

// --- The server's rules (guide_content.check_guide), for the mock API ---

const KNOWN_TYPES = new Set(STEP_TYPES.map((t) => t.value));

function payloadStepProblem(step, ids) {
  const where = `step ${step.id}`;
  if (!KNOWN_TYPES.has(step.type)) return `${where} has unknown type ${step.type}`;
  const options = step.options ?? [];
  if (step.type === 'question' && options.length < MIN_ANSWERS)
    return `${where} needs at least two choices`;
  const jump = options.find((o) => o.goTo && !ids.includes(o.goTo));
  return jump ? `${where} goes to unknown step ${jump.goTo}` : null;
}

// #180: only the last step may finish the guide (moved out of checkGuidePayload's ?? chain).
function finishProblem(step, index, count) {
  return step.finish && index !== count - 1 ? `step ${step.id} finishes the guide but is not the last step` : null;
}

function variantsProblem(step, earlier) {
  if (!step.variesBy) return null;
  const question = earlier[step.variesBy];
  if (!question) return `step ${step.id} varies by ${step.variesBy}, not an earlier question`;
  const choices = question.options
    .filter((o) => !o.pause)
    .map((o) => o.value)
    .sort();
  const given = Object.keys(step.variants ?? {}).sort();
  return given.join() === choices.join()
    ? null
    : `step ${step.id} needs one variant for each of ${choices.join(', ')}`;
}

/** The first problem the server would refuse the guide body for, or null. */
const hasUniqueIds = (ids) => ids.length > 0 && new Set(ids).size === ids.length;

// The first problem with one step: its own fields, finishing too early, or its variants.
function stepProblem(step, index, ids, earlier) {
  return payloadStepProblem(step, ids) ?? finishProblem(step, index, ids.length) ?? variantsProblem(step, earlier);
}

export function checkGuidePayload(body) {
  const ids = body.steps.map((s) => s.id);
  if (!hasUniqueIds(ids)) return 'the guide needs steps with different ids';
  const earlier = {};
  for (const [index, step] of body.steps.entries()) {
    const problem = stepProblem(step, index, ids, earlier);
    if (problem) return problem;
    if (step.type === 'question') earlier[step.id] = step;
  }
  return null;
}
