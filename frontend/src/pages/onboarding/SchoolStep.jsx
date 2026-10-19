import RadioCardGroup from '../../components/RadioCardGroup';
import OnboardingStep, { QUESTION_ID } from './OnboardingStep';

// Question 1 of 5 (wireframe p. 10). The list comes from the API so admin-added schools appear.
export default function SchoolStep({ answers, setAnswer, schools, ...nav }) {
  return (
    <OnboardingStep
      {...nav}
      title="Which school are you starting at?"
      hint="We'll only show tasks that apply to your school."
      canContinue={Boolean(answers.school_id)}
      onNext={() => nav.onNext({ school_id: answers.school_id })}
    >
      <RadioCardGroup
        name="school"
        labelledBy={QUESTION_ID}
        options={schools.map((school) => ({ value: school.id, label: school.name }))}
        value={answers.school_id}
        onChange={(schoolId) => setAnswer('school_id', schoolId)}
      />
    </OnboardingStep>
  );
}
