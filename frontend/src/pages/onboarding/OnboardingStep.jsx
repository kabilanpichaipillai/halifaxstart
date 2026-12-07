import { useEffect, useRef } from 'react';
import OnboardingProgress from '../../components/OnboardingProgress';
import { STEPS } from '../../onboarding/steps';

export const QUESTION_ID = 'onboarding-question';

/**
 * Layout shared by the five questions (wireframes pp. 10–14): progress bar, question, hint, the
 * answer, then Back on the left and Skip / Next (or "See my checklist") on the right.
 */
export default function OnboardingStep({
  index,
  title,
  hint,
  children,
  canContinue,
  saving,
  error,
  onBack,
  onNext,
  onSkip,
}) {
  const headingRef = useRef(null);
  const isLast = index === STEPS.length - 1;

  // Each question is a new screen: move focus to it so screen readers announce it.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  function handleSubmit(event) {
    event.preventDefault();
    if (canContinue && !saving) onNext();
  }

  return (
    <form className="onboarding" onSubmit={handleSubmit} noValidate>
      <OnboardingProgress current={index + 1} total={STEPS.length} />

      <h1 id={QUESTION_ID} className="screen__title onboarding__title" tabIndex={-1} ref={headingRef}>
        {title}
      </h1>
      <p className="screen__text screen__text--muted onboarding__hint">{hint}</p>

      {children}

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}

      <div className="onboarding__actions">
        <button
          type="button"
          className="button button--secondary"
          onClick={onBack}
          disabled={index === 0 || saving}
        >
          Back
        </button>
        <div className="onboarding__actions-end">
          {onSkip && (
            <button type="button" className="link-button" onClick={onSkip} disabled={saving}>
              Skip
            </button>
          )}
          <button type="submit" className="button button--primary" disabled={!canContinue || saving}>
            {isLast ? 'See my checklist' : 'Next'}
          </button>
        </div>
      </div>

      {/* #165: Halifax fact cards either side of the question; CSS shows them on wide screens only. */}
      <aside className="onboarding-facts" aria-label="About Halifax">
        <p className="onboarding-fact onboarding-fact--start">
          Founded June 21, 1749. Halifax is now the largest urban area in Atlantic Canada.
        </p>
        <p className="onboarding-fact onboarding-fact--end">
          The stone Citadel on the hill above downtown was built between 1828 and 1856.
        </p>
      </aside>
    </form>
  );
}
