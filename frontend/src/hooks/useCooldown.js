import { useCallback, useEffect, useState } from 'react';
import { readStorage, writeStorage } from '../utils/storage';

/**
 * Countdown that survives page reloads by storing its end time under `storageKey`.
 * Returns the whole seconds remaining and a `start(seconds)` function.
 */
export function useCooldown(storageKey) {
  const [endsAt, setEndsAt] = useState(() => Number(readStorage(sessionStorage, storageKey)) || 0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt <= Date.now()) return undefined;
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const start = useCallback(
    (seconds) => {
      const current = Date.now();
      const end = current + seconds * 1000;
      setNow(current);
      setEndsAt(end);
      writeStorage(sessionStorage, storageKey, String(end));
    },
    [storageKey],
  );

  return { remaining: Math.max(0, Math.ceil((endsAt - now) / 1000)), start };
}
