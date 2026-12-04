import { useCallback, useEffect, useState } from 'react';
import { readStorage, writeStorage } from '../utils/storage';
import { MS_PER_SECOND } from '../utils/time';

// How often the countdown re-renders: often enough that each second shows on time.
const TICK_MS = 250;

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
    }, TICK_MS);
    return () => clearInterval(id);
  }, [endsAt]);

  const start = useCallback(
    (seconds) => {
      const current = Date.now();
      const end = current + seconds * MS_PER_SECOND;
      setNow(current);
      setEndsAt(end);
      writeStorage(sessionStorage, storageKey, String(end));
    },
    [storageKey],
  );

  return { remaining: Math.max(0, Math.ceil((endsAt - now) / MS_PER_SECOND)), start };
}
