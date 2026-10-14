export default function TextField({ id, label, hint, error, ...inputProps }) {
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={error ? 'field__input field__input--error' : 'field__input'}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId ?? hintId}
        {...inputProps}
      />
      {hintId && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      {errorId && (
        <p id={errorId} className="field__error">
          {error}
        </p>
      )}
    </div>
  );
}
