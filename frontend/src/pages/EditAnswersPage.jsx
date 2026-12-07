import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import Loader from '../components/Loader';
import ProfileField from '../components/ProfileField';
import { AnswerEditor, FIELDS, iconFor } from '../profile/answerFields';
import { useAnswerEditing } from '../profile/useAnswerEditing';
import { todayInHalifax } from '../utils/dates';

function RedoLink() {
  return (
    <Link className="button button--secondary button--link answers-card__redo" to="/onboarding">
      Redo onboarding
    </Link>
  );
}

function LoadFailed({ onRetry }) {
  return (
    <>
      <p className="alert alert--error" role="alert">
        We couldn&apos;t load your answers.
      </p>
      <div className="profile__actions">
        <RedoLink />
        <button type="button" className="button button--secondary" onClick={onRetry}>
          Try again
        </button>
      </div>
    </>
  );
}

function AnswerTile({ field, answers, today }) {
  return (
    <ProfileField
      label={field.label}
      icon={iconFor(field.key)}
      value={field.format(answers.valueOf(field), { schools: answers.schools })}
      editing={answers.editing === field.key}
      saving={answers.saving}
      saved={answers.savedKey === field.key}
      onEdit={() => answers.startEditing(field)}
      onCancel={answers.cancelEditing}
      onSave={() => answers.save(field)}
    >
      <AnswerEditor
        field={field}
        draft={answers.draft}
        error={answers.error}
        onChange={answers.updateDraft}
        today={today}
        schools={answers.schools}
      />
    </ProfileField>
  );
}

function AnswerCards({ answers, user, today }) {
  const [displayNameField, ...rest] = FIELDS;
  return (
    <div className="answers-layout">
      <section className="answers-card" aria-labelledby="answers-account">
        <h2 id="answers-account" className="answers-card__title">
          Account
        </h2>
        <ul className="profile-tiles" aria-label="Account">
          <AnswerTile field={displayNameField} answers={answers} today={today} />
          <ProfileField label="Email" icon={iconFor('email')} value={user?.email} readOnly note=" " />
        </ul>
      </section>

      <section className="answers-card" aria-labelledby="answers-start">
        <div className="answers-card__head">
          <h2 id="answers-start" className="answers-card__title">
            Your Halifax start
          </h2>
          <RedoLink />
        </div>
        {/* F2: school, arrival date and student type recalculate tasks, deadlines and locks. */}
        <p className="answers-card__hint">Changing these updates your checklist and deadlines.</p>
        <ul className="profile-tiles" aria-label="Your Halifax start">
          {rest.map((field) => (
            <AnswerTile key={field.key} field={field} answers={answers} today={today} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/*
 * #14 (wireframe p. 16), opened from Profile → Edit my answers: the seven answers edited in place
 * and Redo onboarding. Answers load from and save to the onboarding API (#132, via onboardingApi
 * from #129), one field per PATCH. #165: an Account card above a "Your Halifax start" card of
 * answer tiles; Log out and the settings links live on the Profile page one click back. #180: the
 * fields, editors and data live in src/profile.
 */
export default function EditAnswersPage() {
  const { user, updateDisplayName } = useAuth();
  const [today] = useState(todayInHalifax);
  const answers = useAnswerEditing({ user, updateDisplayName, today });

  let details = <AnswerCards answers={answers} user={user} today={today} />;
  if (answers.loadFailed) details = <LoadFailed onRetry={answers.retry} />;
  else if (!answers.saved) details = <Loader />;

  return (
    <div className="profile">
      <Link className="back-link profile__back" to="/profile">
        ← Profile
      </Link>
      <h1 className="screen__title profile__title">Edit my answers</h1>

      {details}
    </div>
  );
}
