import CountryCombobox from '../../components/CountryCombobox';
import OnboardingStep from './OnboardingStep';

// Question 4 of 5 (wireframe p. 15): drives the consulate row on the Emergency page (#64).
export default function CountryStep({ answers, setAnswer, ...nav }) {
  return (
    <OnboardingStep
      {...nav}
      title="What is your home country?"
      hint="Start typing and pick from the list."
      canContinue={Boolean(answers.home_country)}
      onNext={() => nav.onNext({ home_country: answers.home_country })}
    >
      <CountryCombobox
        id="home-country"
        label="Home country"
        value={answers.home_country}
        onChange={(code) => setAnswer('home_country', code)}
      />
    </OnboardingStep>
  );
}
