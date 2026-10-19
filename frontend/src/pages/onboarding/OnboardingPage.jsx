import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { onboardingApi } from '../../api';
import { EMPTY_ANSWERS, STEPS, firstUnansweredIndex, resumeIndex, stepIndex } from '../../onboarding/steps';
import SchoolStep from './SchoolStep';
import ProgramStep from './ProgramStep';
import ArrivalStep from './ArrivalStep';
import CountryStep from './CountryStep';
import InternationalStep from './InternationalStep';

const STEP_SCREENS = {
  school: SchoolStep,
  program: ProgramStep,
  arrival: ArrivalStep,
  country: CountryStep,
  international: InternationalStep,
};

const SAVE_ERROR = 'Something went wrong. Please try again.';

/**
 * #13 onboarding: five questions at /onboarding/<step>. Each screen's answer is saved when the
 * student clicks Next, so leaving and coming back lands on the next unanswered question. Answers
 * not saved yet (typed, then Back) are kept while moving between screens.
 */
export default function OnboardingPage() {
  const { step } = useParams();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(null);
  const [answers, setAnswers] = useState(EMPTY_ANSWERS);
  const [schools, setSchools] = useState([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([onboardingApi.getOnboarding(), onboardingApi.getSchools()])
      .then(([state, schoolList]) => {
        if (!active) return;
        setSaved(state);
        setAnswers(state.answers);
        setSchools(schoolList);
      })
      .catch(() => active && setLoadFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

  const setAnswer = useCallback((field, value) => {
    setAnswers((current) => ({ ...current, [field]: value }));
  }, []);

  if (loadFailed) {
    return (
      <div className="screen__body">
        <p className="alert alert--error" role="alert">
          We couldn&apos;t load your answers.
        </p>
        <div className="screen__actions">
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
      </div>
    );
  }

  if (!saved) {
    return (
      <p className="screen__text screen__text--muted" role="status">
        Loading…
      </p>
    );
  }

  const index = stepIndex(step);
  if (index === -1) {
    // Bare /onboarding: resume, or start from the top when redoing answers from Profile.
    const start = saved.completed ? 0 : resumeIndex(saved);
    return <Navigate to={`/onboarding/${STEPS[start].slug}`} replace />;
  }
  // No jumping ahead by URL past a required question that has no answer yet.
  const furthest = Math.min(firstUnansweredIndex(answers), STEPS.length - 1);
  if (index > furthest) return <Navigate to={`/onboarding/${STEPS[furthest].slug}`} replace />;

  const isLast = index === STEPS.length - 1;

  async function handleNext(fields) {
    setSaving(true);
    setSaveError('');
    try {
      const nextSlug = STEPS[Math.min(index + 1, STEPS.length - 1)].slug;
      let state = await onboardingApi.saveOnboardingAnswers(fields, nextSlug);
      if (isLast) state = await onboardingApi.completeOnboarding();
      setSaved(state);
      setSaving(false);
      navigate(isLast ? '/checklist' : `/onboarding/${nextSlug}`);
    } catch {
      setSaveError(SAVE_ERROR);
      setSaving(false);
    }
  }

  function handleBack() {
    setSaveError('');
    navigate(`/onboarding/${STEPS[index - 1].slug}`);
  }

  const Screen = STEP_SCREENS[step];
  return (
    <Screen
      key={step}
      index={index}
      answers={answers}
      setAnswer={setAnswer}
      schools={schools}
      saving={saving}
      error={saveError}
      onBack={handleBack}
      onNext={handleNext}
    />
  );
}
