import { beforeEach, describe, expect, it } from 'vitest';
import { adminLogIn } from '../api/mockAuthApi';
import { createContact, resetMockEmergency } from './mockEmergencyAdminApi';
import { createOrganisation, resetMockOrganisations } from './mockOrganisationsAdminApi';
import { createSchool, resetMockSchools } from './mockSchoolsAdminApi';
import { createTask, listTasks, resetMockTasks, updateTask } from './mockTasksAdminApi';

/*
 * #180: every rule the admin mocks check before saving, and what they save, pinned before their
 * validate() functions are split into one check per rule. Each case changes one field of a valid
 * record, so exactly one rule fails.
 */
const reason = (promise) => promise.then(() => 'saved', (error) => `${error.status} ${error.message}`);

beforeEach(async () => {
  await adminLogIn({ email: 'admin@dal.ca', password: 'Admin-demo-pass1!', rememberMe: false });
  resetMockTasks();
  resetMockEmergency();
  resetMockSchools();
  resetMockOrganisations();
});

describe('mock task rules', () => {
  // A slug of its own, so a blank title reaches the title rule instead of failing to make a slug.
  const TASK = {
    slug: 'library-card',
    title: 'Get a library card',
    short_description: 'Borrow books',
    category: 'settling_in',
    priority_group: 'do_soon',
    deadline_type: 'none',
  };

  it.each([
    ['no title', { title: '  ' }, '422 Enter a title'],
    ['a title over 255', { title: 'x'.repeat(256) }, '422 Enter a title'],
    ['no short description', { short_description: '' }, '422 Enter a short description'],
    ['a bad category', { category: 'Bad Cat' }, '422 Choose a category'],
    ['the personal category', { category: 'personal' }, '422 Choose a category'],
    ['no category', { category: undefined }, '422 Choose a category'],
    ['an unknown group', { priority_group: 'soonish' }, '422 Choose a group'],
    [
      'arrival deadline without days',
      { deadline_type: 'arrival_relative', deadline_days_offset: 1.5 },
      '422 A deadline relative to arrival needs a number of days',
    ],
    ['fixed deadline without a date', { deadline_type: 'fixed_date' }, '422 A fixed deadline needs a date'],
    ['16 documents', { required_documents: Array.from({ length: 16 }, (_, i) => `d${i}`) }, '422 At most 15 documents'],
    [
      '7 links',
      { official_links: Array.from({ length: 7 }, (_, i) => ({ label: `l${i}`, url: 'https://x.ca' })) },
      '422 At most 6 links',
    ],
    [
      'a link without a label',
      { official_links: [{ label: '', url: 'https://x.ca' }] },
      '422 Each link needs a label and an http or https address',
    ],
    [
      'a link that is not http',
      { official_links: [{ label: 'A', url: 'ftp://x.ca' }] },
      '422 Each link needs a label and an http or https address',
    ],
    ['an unknown place', { place_id: 9999 }, '422 The place does not exist'],
    ['an unknown school', { school_ids: [9999] }, '422 A school does not exist'],
    ['an unknown prerequisite', { prerequisite_ids: [9999] }, '422 A prerequisite task does not exist'],
  ])('refuses %s', async (_, change, expected) => {
    expect(await reason(createTask({ ...TASK, ...change }))).toBe(expected);
  });

  it('saves a valid task, trimmed, with its lists sorted and the unused deadline fields cleared', async () => {
    const saved = await createTask({
      ...TASK,
      title: '  Get a library card ',
      full_description: '   ',
      source_url: ' https://halifax.ca ',
      deadline_type: 'arrival_relative',
      deadline_days_offset: 14,
      fixed_deadline_date: '2027-01-01',
      school_ids: [3, 1, 3],
      prerequisite_ids: [2, 1],
      is_application: 1,
    });

    expect(saved).toMatchObject({
      title: 'Get a library card',
      short_description: 'Borrow books',
      full_description: null,
      source_url: 'https://halifax.ca',
      deadline_type: 'arrival_relative',
      deadline_days_offset: 14,
      fixed_deadline_date: null,
      school_ids: [1, 3],
      prerequisite_ids: [1, 2],
      is_application: true,
      is_international_only: false,
      place_id: null,
      estimated_time_minutes: null,
      required_documents: [],
      official_links: [],
    });
  });

  it('names a dependency loop', async () => {
    const [first] = await listTasks();
    const second = await createTask({ ...TASK, prerequisite_ids: [first.id] });

    expect(await reason(updateTask(first.id, { ...first, prerequisite_ids: [second.id] }))).toMatch(
      /^422 Dependency loop: .+ → .+ → .+$/,
    );
  });
});

describe('mock emergency contact rules', () => {
  const CONTACT = { section: 'health', name: 'Walk-in clinic', phone: '902-555-0100', school_id: null, sort_order: 0 };

  it.each([
    ['no name', { name: ' ' }, '422 Name is required'],
    ['a name that is not text', { name: 7 }, '422 Name is required'],
    ['a name over 255', { name: 'x'.repeat(256) }, '422 Name is too long'],
    ['a phone that cannot be dialled', { phone: 'call me' }, '422 Enter a phone number of at least 3 digits'],
    ['an unknown section', { section: 'fire' }, '422 Unknown section'],
    ['a negative order', { sort_order: -1 }, '422 Sort order must be a whole number from 0 to 10000'],
    ['an order over 10000', { sort_order: 10001 }, '422 Sort order must be a whole number from 0 to 10000'],
    ['a fractional order', { sort_order: 1.5 }, '422 Sort order must be a whole number from 0 to 10000'],
    ['an unknown school', { school_id: 9999 }, '422 School not found'],
  ])('refuses %s', async (_, change, expected) => {
    expect(await reason(createContact({ ...CONTACT, ...change }))).toBe(expected);
  });

  it('saves a valid number, trimmed, with order 0 and every student by default', async () => {
    const saved = await createContact({ section: 'health', name: ' Clinic ', phone: ' 811 ' });

    expect(saved).toMatchObject({ section: 'health', name: 'Clinic', phone: '811', school_id: null, sort_order: 0 });
  });
});

describe('mock school rules', () => {
  it.each([
    ['no name', { name: '', short_name: 'AST' }, '422 Name is required (150 characters max)'],
    ['a name over 150', { name: 'x'.repeat(151), short_name: 'AST' }, '422 Name is required (150 characters max)'],
    ['no short name', { name: 'Atlantic', short_name: ' ' }, '422 Short name is required (20 characters max)'],
    ['a short name over 20', { name: 'Atlantic', short_name: 'x'.repeat(21) }, '422 Short name is required (20 characters max)'],
    ['a short name in use, in any case', { name: 'Another', short_name: 'dal' }, '409 That short name is already used'],
  ])('refuses %s', async (_, data, expected) => {
    expect(await reason(createSchool(data))).toBe(expected);
  });

  it('saves a valid school, trimmed, with empty text as null', async () => {
    const saved = await createSchool({ name: ' Atlantic ', short_name: ' AST ', city: ' ', website: '', includes_transit_pass: 1 });

    expect(saved).toMatchObject({ name: 'Atlantic', short_name: 'AST', city: null, website: null, includes_transit_pass: true });
  });
});

describe('mock organisation rules', () => {
  const ORG = { name: 'Chess club', school_id: 1, type: 'student_union' };

  it.each([
    ['no name', { name: '  ' }, '422 Name is required (150 characters max)'],
    ['a name over 150', { name: 'x'.repeat(151) }, '422 Name is required (150 characters max)'],
    ['an unknown type', { type: 'club' }, '422 Choose a type'],
    ['an unknown school', { school_id: 9999 }, '422 Choose a school'],
    [
      "a name the school already has, in any case",
      { name: 'dalhousie student union' },
      '409 That school already has an organisation with this name',
    ],
  ])('refuses %s', async (_, change, expected) => {
    expect(await reason(createOrganisation({ ...ORG, ...change }))).toBe(expected);
  });

  it('saves a valid organisation with its school name', async () => {
    const saved = await createOrganisation({ ...ORG, name: ' Chess club ', school_id: '1' });

    expect(saved).toMatchObject({ name: 'Chess club', school_id: 1, school_name: 'Dalhousie University', type: 'student_union' });
  });
});
