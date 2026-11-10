import { STARTER_QUESTIONS } from '../../ask/starterQuestions';

/** #57 empty state: four questions to tap. Tapping one sends it, it doesn't just fill the box. */
export default function StarterQuestions({ onPick }) {
  return (
    <section className="ask-starters" aria-labelledby="ask-starters-heading">
      <h2 id="ask-starters-heading" className="ask-starters__title">
        Ask anything about settling in Halifax
      </h2>
      <p className="screen__text screen__text--muted">
        Answers come only from HfxStart&apos;s checked tasks and places. Try one of these:
      </p>
      <ul className="ask-starters__list">
        {STARTER_QUESTIONS.map((question) => (
          <li key={question}>
            <button type="button" className="ask-starters__button" onClick={() => onPick(question)}>
              {question}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
