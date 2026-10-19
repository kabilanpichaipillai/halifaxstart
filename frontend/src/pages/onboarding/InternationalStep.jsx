import RadioCardGroup from '../../components/RadioCardGroup';
import OnboardingStep, { QUESTION_ID } from './OnboardingStep';

const OPTIONS = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

// Question 5 of 5 (wireframe p. 14): decides whether international-only tasks show (#19).
export default function InternationalStep({ answers, setAnswer, ...nav }) {
  const value = answers.is_international === null ? '' : answers.is_international ? 'yes' : 'no';

  return (
    <OnboardingStep
      {...nav}
      title="Are you an international student?"
      hint="You're international if you're studying in Canada on a study permit."
      canContinue={value !== ''}
      onNext={() => nav.onNext({ is_international: answers.is_international })}
    >
      <RadioCardGroup
        name="international"
        labelledBy={QUESTION_ID}
        options={OPTIONS}
        value={value}
        onChange={(choice) => setAnswer('is_international', choice === 'yes')}
      />
    </OnboardingStep>
  );
}
