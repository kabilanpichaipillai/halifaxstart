import TextField from '../../components/TextField';
import OnboardingStep from './OnboardingStep';

// Question 2 of 5 (wireframe p. 11): optional free text; it doesn't change which tasks show yet.
export default function ProgramStep({ answers, setAnswer, ...nav }) {
  function handleSkip() {
    // Skip moves on without saving anything, so drop whatever was typed.
    setAnswer('program', '');
    nav.onNext({ program: null });
  }

  return (
    <OnboardingStep
      {...nav}
      title="What will you study?"
      hint="This one is optional."
      canContinue
      onNext={() => nav.onNext({ program: answers.program.trim() || null })}
      onSkip={handleSkip}
    >
      <TextField
        id="program"
        name="program"
        label="Program"
        placeholder="For example, Bachelor of Commerce"
        autoComplete="off"
        maxLength={255}
        value={answers.program}
        onChange={(event) => setAnswer('program', event.target.value)}
      />
    </OnboardingStep>
  );
}
