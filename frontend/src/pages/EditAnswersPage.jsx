import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, onboardingApi } from '../api';
import { useAuth } from '../auth/AuthContext';
import CountryCombobox from '../components/CountryCombobox';
import DateField from '../components/DateField';
import ProfileField from '../components/ProfileField';
import RadioCardGroup from '../components/RadioCardGroup';
import TextField from '../components/TextField';
import Loader from '../components/Loader';
import COUNTRIES from '../data/countries.json';
import { formatDisplayDate, todayInHalifax } from '../utils/dates';
import { isInArrivalRange } from '../validation/arrivalDate';
import {
  validateHomeCountry,
  validateInternational,
  validateProfileArrival,
  validateSchool,
} from '../validation/profile';
import { UNPROCESSABLE } from '../api/statusCodes';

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

const iconFor = (key) => (
  <svg viewBox="0 0 24 24" width="20" height="20">
    <path d={ICON_PATHS[key]} />
  </svg>
);

const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const SAVE_ERROR = 'Something went wrong. Please try again.';

const countryName = (code) => COUNTRIES.find((country) => country.code === code)?.name ?? '';

/*
 * The six editable fields. `toDraft` turns the saved value into what the control edits;
 * `fromDraft` checks the draft and returns the value to save, or an error to show.
 * `account` fields are saved to the account (PATCH /auth/me), the rest to the onboarding answers.
 */
const FIELDS = [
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
    format: (value) => (value === null ? '' : value ? 'Yes' : 'No'),
    toDraft: (value) => (value === null ? '' : value ? 'yes' : 'no'),
    fromDraft: (draft) => ({ value: draft === 'yes', error: validateInternational(draft) }),
  },
];

/*
 * #14 (wireframe p. 16), opened from Profile → Edit my answers: the seven answers edited in place
 * and Redo onboarding. Answers load from and save to the onboarding API (#132, via onboardingApi
 * from #129), one field per PATCH. #165: an Account card above a "Your Halifax start" card of
 * answer tiles; Log out and the settings links live on the Profile page one click back.
 */
export default function EditAnswersPage() {
  const { user, updateDisplayName } = useAuth();
  const [today] = useState(todayInHalifax);
  const [saved, setSaved] = useState(null);
  const [schools, setSchools] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedKey, setSavedKey] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([onboardingApi.getOnboarding(), onboardingApi.getSchools()])
      .then(([state, schoolList]) => {
        if (!active) return;
        setSaved(state);
        setSchools(schoolList);
      })
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

  const valueOf = (field) => (field.account ? user?.displayName : saved.answers[field.key]);

  function startEditing(field) {
    setEditing(field.key);
    setDraft(field.toDraft(valueOf(field)));
    setError('');
    setSavedKey(null);
  }

  function cancelEditing() {
    // Nothing was kept, so the row shows its saved value again.
    setEditing(null);
    setError('');
  }

  function updateDraft(nextDraft) {
    setDraft(nextDraft);
    if (error) setError('');
  }

  function finishSaving(field) {
    setSaving(false);
    setEditing(null);
    setSavedKey(field.key);
  }

  async function save(field) {
    const { value, error: problem } = field.fromDraft(draft, { today, schools });
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      if (field.account) {
        await updateDisplayName(value);
      } else {
        // Keep current_step as it is, so editing here never moves where onboarding resumes.
        const state = await onboardingApi.saveOnboardingAnswers(
          { [field.key]: value },
          saved.current_step,
        );
        setSaved(state);
      }
      finishSaving(field);
    } catch (caught) {
      // A 422 carries the server's reason (e.g. "Unknown school"); anything else is generic.
      const reason = caught instanceof ApiError && caught.status === UNPROCESSABLE ? caught.message : '';
      setError(reason && reason !== 'Request failed' ? reason : SAVE_ERROR);
      setSaving(false);
    }
  }

  function renderEditor(field) {
    const id = `profile-${field.key.replaceAll('_', '-')}`;
    switch (field.key) {
      case 'display_name':
      case 'program':
        return (
          <TextField
            id={id}
            label={field.label}
            placeholder={
              field.key === 'program' ? 'Optional, e.g. Bachelor of Commerce' : 'Optional'
            }
            autoComplete="off"
            maxLength={field.key === 'program' ? MAX_PROGRAM_LENGTH : MAX_DISPLAY_NAME_LENGTH}
            error={error}
            value={draft}
            onChange={(event) => updateDraft(event.target.value)}
          />
        );
      case 'school_id':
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
              onChange={(event) => updateDraft(event.target.value)}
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
      case 'arrival_date':
        return (
          <DateField
            id={id}
            label={field.label}
            value={draft}
            error={error}
            selected={validateProfileArrival(draft, today).value}
            today={today}
            isSelectable={(iso) => isInArrivalRange(iso, today)}
            onChange={updateDraft}
            onPick={(iso) => updateDraft(formatDisplayDate(iso))}
          />
        );
      case 'home_country':
        return (
          <>
            <CountryCombobox id={id} label={field.label} value={draft} onChange={updateDraft} />
            {error && <p className="field__error">{error}</p>}
          </>
        );
      case 'is_international':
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
              onChange={updateDraft}
            />
            {error && <p className="field__error">{error}</p>}
          </div>
        );
      default:
        return null;
    }
  }

  function renderField(field) {
    return (
      <ProfileField
        key={field.key}
        label={field.label}
        icon={iconFor(field.key)}
        value={field.format(valueOf(field), { schools })}
        editing={editing === field.key}
        saving={saving}
        saved={savedKey === field.key}
        onEdit={() => startEditing(field)}
        onCancel={cancelEditing}
        onSave={() => save(field)}
      >
        {renderEditor(field)}
      </ProfileField>
    );
  }

  const redoLink = (
    <Link className="button button--secondary button--link answers-card__redo" to="/onboarding">
      Redo onboarding
    </Link>
  );

  function renderDetails() {
    if (loadFailed) {
      return (
        <>
          <p className="alert alert--error" role="alert">
            We couldn&apos;t load your answers.
          </p>
          <div className="profile__actions">
            {redoLink}
            <button
              type="button"
              className="button button--secondary"
              onClick={() => {
                setLoadFailed(false);
                setAttempt((count) => count + 1);
              }}
            >
              Try again
            </button>
          </div>
        </>
      );
    }
    if (!saved) {
      return (
        <Loader />
      );
    }
    const [displayNameField, ...answers] = FIELDS;
    return (
      <div className="answers-layout">
        <section className="answers-card" aria-labelledby="answers-account">
          <h2 id="answers-account" className="answers-card__title">
            Account
          </h2>
          <ul className="profile-tiles" aria-label="Account">
            {renderField(displayNameField)}
            <ProfileField
              label="Email"
              icon={iconFor('email')}
              value={user?.email}
              readOnly
              note=" "
            />
          </ul>
        </section>

        <section className="answers-card" aria-labelledby="answers-start">
          <div className="answers-card__head">
            <h2 id="answers-start" className="answers-card__title">
              Your Halifax start
            </h2>
            {redoLink}
          </div>
          {/* F2: school, arrival date and student type recalculate tasks, deadlines and locks. */}
          <p className="answers-card__hint">
            Changing these updates your checklist and deadlines.
          </p>
          <ul className="profile-tiles" aria-label="Your Halifax start">
            {answers.map(renderField)}
          </ul>
        </section>
      </div>
    );
  }

  return (
    <div className="profile">
      <Link className="back-link profile__back" to="/profile">
        ← Profile
      </Link>
      <h1 className="screen__title profile__title">Edit my answers</h1>

      {renderDetails()}
    </div>
  );
}
