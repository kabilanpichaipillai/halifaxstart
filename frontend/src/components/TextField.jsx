// The hint shows only while there is no error; the error takes its place.
function messageIds(id, hint, error) {
  if (error) return { errorId: `${id}-error`, hintId: undefined };
  return { errorId: undefined, hintId: hint ? `${id}-hint` : undefined };
}

function FieldMessage({ id, className, children }) {
  return id ? (
    <p id={id} className={className}>
      {children}
    </p>
  ) : null;
}

export default function TextField({ id, label, hint, error, ...inputProps }) {
  const { hintId, errorId } = messageIds(id, hint, error);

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
      <FieldMessage id={hintId} className="field__hint">
        {hint}
      </FieldMessage>
      <FieldMessage id={errorId} className="field__error">
        {error}
      </FieldMessage>
    </div>
  );
}
