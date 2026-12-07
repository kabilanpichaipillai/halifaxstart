import { useEffect, useState } from 'react';
import { ApiError, onboardingApi } from '../api';
import { UNPROCESSABLE } from '../api/statusCodes';

const SAVE_ERROR = 'Something went wrong. Please try again.';

// A 422 carries the server's reason (e.g. "Unknown school"); anything else is generic.
function saveErrorMessage(caught) {
  const reason = caught instanceof ApiError && caught.status === UNPROCESSABLE ? caught.message : '';
  return reason && reason !== 'Request failed' ? reason : SAVE_ERROR;
}

/**
 * #180: Edit my answers' data, moved out of the page. The answers and schools load from the
 * onboarding API (#132); one field is edited at a time and saved with its own PATCH.
 */
export function useAnswerEditing({ user, updateDisplayName, today }) {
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

  async function saveValue(field, value) {
    if (field.account) {
      await updateDisplayName(value);
      return;
    }
    // Keep current_step as it is, so editing here never moves where onboarding resumes.
    setSaved(await onboardingApi.saveOnboardingAnswers({ [field.key]: value }, saved.current_step));
  }

  async function save(field) {
    const { value, error: problem } = field.fromDraft(draft, { today, schools });
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      await saveValue(field, value);
      setSaving(false);
      setEditing(null);
      setSavedKey(field.key);
    } catch (caught) {
      setError(saveErrorMessage(caught));
      setSaving(false);
    }
  }

  function retry() {
    setLoadFailed(false);
    setAttempt((count) => count + 1);
  }

  return {
    saved,
    schools,
    loadFailed,
    retry,
    editing,
    draft,
    error,
    saving,
    savedKey,
    valueOf,
    startEditing,
    cancelEditing,
    updateDraft,
    save,
  };
}
