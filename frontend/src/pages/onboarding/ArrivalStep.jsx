import { useState } from 'react';
import DateField from '../../components/DateField';
import { formatDisplayDate, todayInHalifax } from '../../utils/dates';
import { isInArrivalRange, validateArrivalDate } from '../../validation/arrivalDate';
import OnboardingStep from './OnboardingStep';

const FULL_DATE_LENGTH = 'DD/MM/YYYY'.length;

// Question 3 of 5 (wireframes pp. 12–13): past and future dates within a year either side.
export default function ArrivalStep({ answers, setAnswer, ...nav }) {
  const [today] = useState(todayInHalifax);
  const [text, setText] = useState(() =>
    answers.arrival_date ? formatDisplayDate(answers.arrival_date) : '',
  );
  // Don't complain while the student is still typing: wait for a full date or leaving the field.
  const [showError, setShowError] = useState(false);
  const { value, error } = validateArrivalDate(text, today);

  function update(nextText) {
    setText(nextText);
    // Only a valid date counts as an answer; until then Next stays disabled.
    setAnswer('arrival_date', validateArrivalDate(nextText, today).value);
    if (nextText.trim().length >= FULL_DATE_LENGTH) setShowError(true);
  }

  return (
    <OnboardingStep
      {...nav}
      title="When do you arrive in Halifax?"
      hint="If you haven't arrived yet, pick the date you land. Your deadlines count from this day."
      canContinue={Boolean(value)}
      onNext={() => nav.onNext({ arrival_date: value })}
    >
      <DateField
        id="arrival-date"
        label="Arrival date"
        value={text}
        error={showError ? error : ''}
        selected={value}
        today={today}
        isSelectable={(iso) => isInArrivalRange(iso, today)}
        onChange={update}
        onBlur={() => setShowError(true)}
        onPick={(iso) => update(formatDisplayDate(iso))}
      />
    </OnboardingStep>
  );
}
