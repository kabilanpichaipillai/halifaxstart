import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, onboardingApi } from '../api';
import { useAuth } from '../auth/AuthContext';
import CountryCombobox from '../components/CountryCombobox';
import DateField from '../components/DateField';
import ProfileField from '../components/ProfileField';
import RadioCardGroup from '../components/RadioCardGroup';
import TextField from '../components/TextField';
import COUNTRIES from '../data/countries.json';
import { formatDisplayDate, todayInHalifax } from '../utils/dates';
import { isInArrivalRange } from '../validation/arrivalDate';
import {
  validateHomeCountry,
  validateInternational,
  validateProfileArrival,
  validateSchool,
} from '../validation/profile';

const LINKS = [
  { to: '/settings/notifications', label: 'Notification settings' },
  { to: '/emergency', label: 'Emergency numbers' },
];

const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

const SAVE_ERROR = 'Something went wrong. Please try again.';

const countryName = (code) => COUNTRIES.find((country) => country.code === code)?.name ?? '';

/*
 * The six editable fields. `toDraft` turns the saved value into what the control edits;
 * `fromDraft` checks the draft and returns the value to save, or an error to show.
 * `local` fields have no endpoint yet and are only kept on this page.
 */
const FIELDS = [
  {
    key: 'display_name',
    label: 'Display name',
    // #14: users.display_name has no API yet (no PATCH /auth/me), so it isn't saved.
    local: true,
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
 * #14 (wireframe p. 16), opened from Profile → Edit my answers: the seven answers edited in place,
 * Redo onboarding, Log out (#5) and two links. Answers load from and save to the onboarding API
 * (#132, via onboardingApi from #129), one field per PATCH.
 */
export default function EditAnswersPage() {
  const { user, logOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [today] = useState(todayInHalifax);
  const [saved, setSaved] = useState(null);
  const [schools, setSchools] = useState([]);
  const [displayName, setDisplayName] = useState('');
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

  async function handleLogOut() {
    setLoggingOut(true);
    // Once signed out, the route guard sends the student to the log in screen.
    await logOut().catch(() => {});
  }

  const valueOf = (field) => (field.local ? displayName : saved.answers[field.key]);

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
    if (field.local) {
      setDisplayName(value);
      finishSaving(field);
      return;
    }
    setSaving(true);
    try {
      // Keep current_step as it is, so editing here never moves where onboarding resumes.
      const state = await onboardingApi.saveOnboardingAnswers(
        { [field.key]: value },
        saved.current_step,
      );
      setSaved(state);
      finishSaving(field);
    } catch (caught) {
      // A 422 carries the server's reason (e.g. "Unknown school"); anything else is generic.
      const reason = caught instanceof ApiError && caught.status === 422 ? caught.message : '';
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
            maxLength={field.key === 'program' ? 255 : 100}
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

  function renderDetails() {
    if (loadFailed) {
      return (
        <>
          <p className="alert alert--error" role="alert">
            We couldn&apos;t load your answers.
          </p>
          <div className="profile__actions">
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
        <p className="screen__text screen__text--muted" role="status">
          Loading…
        </p>
      );
    }
    const [displayNameField, ...answers] = FIELDS;
    return (
      <>
        <p className="profile__preview-note">
          Your display name isn&apos;t saved to your account yet.
        </p>
        <ul className="profile__fields" aria-label="Your details">
          {renderField(displayNameField)}
          <ProfileField label="Email" value={user?.email} readOnly note=" " />
          {answers.map(renderField)}
        </ul>
      </>
    );
  }

  return (
    <div className="profile">
      <Link className="back-link profile__back" to="/profile">
        ← Profile
      </Link>
      <h1 className="screen__title profile__title">Your profile</h1>

      {renderDetails()}

      <div className="profile__actions">
        <Link className="button button--secondary button--link" to="/onboarding">
          Redo onboarding
        </Link>
        <button
          type="button"
          className="button button--secondary"
          onClick={handleLogOut}
          disabled={loggingOut}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </div>

      <ul className="profile__links" aria-label="More settings">
        {LINKS.map(({ to, label }) => (
          <li key={to}>
            <Link className="link" to={to}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
