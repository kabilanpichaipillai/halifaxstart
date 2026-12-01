const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab and Shift+Tab inside an open dialog (call from its onKeyDown). */
export function keepTabInside(event, container) {
  if (event.key !== 'Tab' || !container) return;
  const target = wrapTarget(event.shiftKey, [...container.querySelectorAll(FOCUSABLE)]);
  if (!target) return;
  event.preventDefault();
  target.focus();
}

// Where Tab wraps to: from the last control to the first (Shift+Tab: first to last); null otherwise.
function wrapTarget(backwards, nodes) {
  const [from, to] = backwards ? [nodes[0], nodes.at(-1)] : [nodes.at(-1), nodes[0]];
  return document.activeElement === from ? to : null;
}

/** While a dialog is open, the page behind it doesn't scroll. */
export function lockPageScroll() {
  const { overflow } = document.body.style;
  document.body.style.overflow = 'hidden';
  return () => {
    document.body.style.overflow = overflow;
  };
}
