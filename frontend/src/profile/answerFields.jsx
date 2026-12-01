import CountryCombobox from '../components/CountryCombobox';
import DateField from '../components/DateField';
import RadioCardGroup from '../components/RadioCardGroup';
import TextField from '../components/TextField';
import COUNTRIES from '../data/countries.json';
import { formatDisplayDate } from '../utils/dates';
import { isInArrivalRange } from '../validation/arrivalDate';
import {
  validateHomeCountry,
  validateInternational,
  validateProfileArrival,
  validateSchool,
} from '../validation/profile';

/*
 * #180: the answers Edit my answers (#14) shows and how each is edited, moved out of
 * pages/EditAnswersPage.jsx so the page is short and src/pages and src/components do not grow.
 */

// As in the backend: student_profiles.program and users.display_name.
const MAX_PROGRAM_LENGTH = 255;
const MAX_DISPLAY_NAME_LENGTH = 100;

// #165: one small line icon per answer tile (24px grid, drawn with the stroke styles in CSS).
const ICON_PATHS = {
  display_name: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1.2-3.4 4-5 7.5-5s6.3 1.6 7.5 5',
  email: 'M4 6h16v12H4zM4 7l8 6 8-6',
  school_id: 'M12 5l10 4.5-10 4.5L2 9.5zM6.5 12v4.2c0 1.3 2.5 2.8 5.5 2.8s5.5-1.5 5.5-2.8V12',
  program: 'M5 4h11l3 3v13H5zM9 10h6M9 14h6',
  arrival_date: 'M4 7h16v13H4zM4 11h16M8 4v5M16 4v5',
  home_country:
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9' +
    'c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3',
  is_international: 'M3 14l18-6-6 13-3-6zM12 15l9-7',
};

export const iconFor = (key) => (
  <svg viewBox="0 0 24 24" width="20" height="20">
    <path d={ICON_PATHS[key]} />
  </svg>
);

const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const countryName = (code) => COUNTRIES.find((country) => country.code === code)?.name ?? '';

const yesNo = (value, yes, no) => {
  if (value === null) return '';
  return value ? yes : no;
};

/*
 * The six editable fields. `toDraft` turns the saved value into what the control edits;
 * `fromDraft` checks the draft and returns the value to save, or an error to show.
 * `account` fields are saved to the account (PATCH /auth/me), the rest to the onboarding answers.
 */
export const FIELDS = [
  {
    key: 'display_name',
    label: 'Display name',
    // #155: users.display_name, saved through PATCH /auth/me; the checklist greets the student with it.
    account: true,
    format: (value) => value,
    toDraft: (value) => value ?? '',
    fromDraft: (draft) => ({ value: draft.trim() }),
  },
  {
    key: 'school_id',
    label: 'School',
    format: (value, { schools }) => schools.find((school) => school.id === value)?.name ?? '',
    toDraft: (value) => (value === '' || value === null ? '' : String(value)),
    // Ids are integers from the backend and short codes in the mock, so match on the text.
    fromDraft: (draft, { schools }) => ({
      value: schools.find((school) => String(school.id) === draft)?.id ?? '',
      error: validateSchool(draft),
    }),
  },
  {
    key: 'program',
    label: 'Program',
    format: (value) => value,
    toDraft: (value) => value ?? '',
    // An empty program is sent as null, which clears it (#13 contract).
    fromDraft: (draft) => ({ value: draft.trim() || null }),
  },
  {
    key: 'arrival_date',
    label: 'Arrival date',
    format: (value) => (value ? formatDisplayDate(value) : ''),
    toDraft: (value) => (value ? formatDisplayDate(value) : ''),
    fromDraft: (draft, { today }) => validateProfileArrival(draft, today),
  },
  {
    key: 'home_country',
    label: 'Home country',
    format: countryName,
    toDraft: (value) => value ?? '',
    fromDraft: (draft) => ({ value: draft, error: validateHomeCountry(draft) }),
  },
  {
    key: 'is_international',
    label: 'International student',
    format: (value) => yesNo(value, 'Yes', 'No'),
    toDraft: (value) => yesNo(value, 'yes', 'no'),
    fromDraft: (draft) => ({ value: draft === 'yes', error: validateInternational(draft) }),
  },
];

// Each editor gets { id, field, draft, error, onChange, today, schools }.
function TextAnswer({ id, field, draft, error, onChange }) {
  const program = field.key === 'program';
  return (
    <TextField
      id={id}
      label={field.label}
      placeholder={program ? 'Optional, e.g. Bachelor of Commerce' : 'Optional'}
      autoComplete="off"
      maxLength={program ? MAX_PROGRAM_LENGTH : MAX_DISPLAY_NAME_LENGTH}
      error={error}
      value={draft}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function SchoolAnswer({ id, field, draft, error, onChange, schools }) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {field.label}
      </label>
      <select
        id={id}
        className={error ? 'field__input field__input--error' : 'field__input'}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        value={draft}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Select your school</option>
        {schools.map((school) => (
          <option key={school.id} value={String(school.id)}>
            {school.name}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} className="field__error">
          {error}
        </p>
      )}
    </div>
  );
}

function ArrivalAnswer({ id, field, draft, error, onChange, today }) {
  return (
    <DateField
      id={id}
      label={field.label}
      value={draft}
      error={error}
      selected={validateProfileArrival(draft, today).value}
      today={today}
      isSelectable={(iso) => isInArrivalRange(iso, today)}
      onChange={onChange}
      onPick={(iso) => onChange(formatDisplayDate(iso))}
    />
  );
}

function CountryAnswer({ id, field, draft, error, onChange }) {
  return (
    <>
      <CountryCombobox id={id} label={field.label} value={draft} onChange={onChange} />
      {error && <p className="field__error">{error}</p>}
    </>
  );
}

function InternationalAnswer({ id, draft, error, onChange }) {
  return (
    <div className="field">
      <p className="field__label" id={`${id}-label`}>
        Are you an international student?
      </p>
      <RadioCardGroup
        name="profile-international"
        labelledBy={`${id}-label`}
        options={YES_NO}
        value={draft}
        onChange={onChange}
      />
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

const EDITORS = {
  display_name: TextAnswer,
  program: TextAnswer,
  school_id: SchoolAnswer,
  arrival_date: ArrivalAnswer,
  home_country: CountryAnswer,
  is_international: InternationalAnswer,
};

/** The control that edits one answer (in place of the old renderEditor switch). */
export function AnswerEditor(props) {
  const Editor = EDITORS[props.field.key];
  return Editor ? <Editor id={`profile-${props.field.key.replaceAll('_', '-')}`} {...props} /> : null;
}
