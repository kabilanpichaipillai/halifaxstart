import { PERCENT } from '../utils/numbers';
// #13: "Question N of 5" with a bar filled to N/5.
export default function OnboardingProgress({ current, total }) {
  return (
    <div className="onboarding-progress">
      <span id="onboarding-progress-label" className="onboarding-progress__label">
        Question {current} of {total}
      </span>
      <div
        className="onboarding-progress__track"
        role="progressbar"
        aria-labelledby="onboarding-progress-label"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
      >
        <div className="onboarding-progress__fill" style={{ width: `${(current / total) * PERCENT}%` }} />
      </div>
    </div>
  );
}
