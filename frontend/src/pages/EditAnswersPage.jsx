import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import CountryCombobox from '../components/CountryCombobox';
import DateField from '../components/DateField';
import ProfileField from '../components/ProfileField';
import RadioCardGroup from '../components/RadioCardGroup';
import TextField from '../components/TextField';
import COUNTRIES from '../data/countries.json';
import { SAMPLE_PROFILE, SAMPLE_SCHOOLS } from '../profile/sampleProfile';
import { formatDisplayDate, todayInHalifax } from '../utils/dates';
import {
  latestProfileArrival,
  validateHomeCountry,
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

// #14 UI phase: Save only updates this page's state, after a short pause to show "Saving…".
const SAVE_DELAY_MS = import.meta.env.MODE === 'test' ? 0 : 400;

const schoolName = (id) => SAMPLE_SCHOOLS.find((school) => school.id === id)?.name ?? '';
const countryName = (code) => COUNTRIES.find((country) => country.code === code)?.name ?? '';

/*
 * The six editable fields. `toDraft` turns the saved value into what the control edits;
 * `fromDraft` checks the draft and returns the value to keep, or an error to show.
 */
const FIELDS = [
  {
    key: 'display_name',
    label: 'Display name',
    format: (value) => value,
    toDraft: (value) => value ?? '',
    fromDraft: (draft) => ({ value: draft.trim() }),
  },
  {
    key: 'school_id',
    label: 'School',
    format: schoolName,
    toDraft: (value) => (value ? String(value) : ''),
    fromDraft: (draft) => ({ value: Number(draft) || '', error: validateSchool(draft) }),
  },
  {
    key: 'program',
    label: 'Program',
    format: (value) => value,
    toDraft: (value) => value ?? '',
    fromDraft: (draft) => ({ value: draft.trim() }),
  },
  {
    key: 'arrival_date',
    label: 'Arrival date',
    format: (value) => (value ? formatDisplayDate(value) : ''),
    toDraft: (value) => (value ? formatDisplayDate(value) : ''),
    fromDraft: (draft, today) => validateProfileArrival(draft, today),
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
    fromDraft: (draft) => ({ value: draft === 'yes' }),
  },
];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/*
 * #14 (wireframe p. 16), opened from Profile → Edit my answers: the seven answers edited in place,
 * Redo onboarding, Log out (#5) and two links.
 */
export default function EditAnswersPage() {
  const { user, logOut } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [today] = useState(todayInHalifax);
  const [profile, setProfile] = useState(SAMPLE_PROFILE);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedKey, setSavedKey] = useState(null);

  async function handleLogOut() {
    setLoggingOut(true);
    // Once signed out, the route guard sends the student to the log in screen.
    await logOut().catch(() => {});
  }

  function startEditing(field) {
    setEditing(field.key);
    setDraft(field.toDraft(profile[field.key]));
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

  async function save(field) {
    const { value, error: problem } = field.fromDraft(draft, today);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    await delay(SAVE_DELAY_MS);
    setProfile((current) => ({ ...current, [field.key]: value }));
    setSaving(false);
    setEditing(null);
    setSavedKey(field.key);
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
              {SAMPLE_SCHOOLS.map((school) => (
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
            isSelectable={(iso) => iso < latestProfileArrival(today)}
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
        value={field.format(profile[field.key])}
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

  const [displayName, ...answers] = FIELDS;
  return (
    <div className="profile">
      <Link className="back-link profile__back" to="/profile">
        ← Profile
      </Link>
      <h1 className="screen__title profile__title">Your profile</h1>
      <p className="profile__preview-note">
        Preview: changes stay on this page and aren&apos;t saved to your account yet.
      </p>

      <ul className="profile__fields" aria-label="Your details">
        {renderField(displayName)}
        <ProfileField label="Email" value={user?.email} readOnly note="Can't be changed" />
        {answers.map(renderField)}
      </ul>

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
