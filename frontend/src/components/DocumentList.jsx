/**
 * #18: the student ticks off each document as they get it ready; ticks are saved for them. The
 * task page and the visit pack (#55) share this list and the same saved ticks.
 */
export default function DocumentList({ documents, ticked, onToggle, error }) {
  return (
    <>
      <ul className="task-page__documents">
        {documents.map((document) => (
          <li key={document}>
            <label className="checkbox">
              <input
                type="checkbox"
                className="checkbox__input"
                checked={ticked.includes(document)}
                onChange={(event) => onToggle(document, event.target.checked)}
              />
              {document}
            </label>
          </li>
        ))}
      </ul>
      <p
        className={error ? 'alert alert--error task-page__status-message' : 'checklist__notice'}
        role="status"
      >
        {error && "We couldn't save that tick. Please try again."}
      </p>
    </>
  );
}
