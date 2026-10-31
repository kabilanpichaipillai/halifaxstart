import { useEffect, useRef, useState } from 'react';
import { keepTabInside, lockPageScroll } from './dialogFocus';

/**
 * Asks once before doing something (e.g. #21 Delete, wireframe p. 26). `onConfirm()` may throw;
 * the dialog then stays open with `errorText`. Focus starts on Cancel, the safe choice.
 * `message` is a sentence, or elements such as paragraphs and a list of links (#20).
 */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  busyLabel,
  errorText,
  onConfirm,
  onCancel,
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
    return lockPageScroll();
  }, []);

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!busy) onCancel();
      return;
    }
    keepTabInside(event, dialogRef.current);
  }

  async function confirm() {
    setBusy(true);
    setFailed(false);
    try {
      await onConfirm();
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialogRef}
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-heading"
        aria-describedby="confirm-dialog-message"
        onKeyDown={handleKeyDown}
      >
        <h2 id="confirm-dialog-heading" className="dialog__title">
          {title}
        </h2>
        <div id="confirm-dialog-message" className="dialog__lead">
          {typeof message === 'string' ? <p className="dialog__text">{message}</p> : message}
        </div>
        {failed && (
          <p className="alert alert--error" role="alert">
            {errorText}
          </p>
        )}
        <div className="dialog__actions">
          <button
            ref={cancelRef}
            type="button"
            className="button button--secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={confirm}
            disabled={busy}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
