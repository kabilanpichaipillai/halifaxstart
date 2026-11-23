import { useEffect, useState } from 'react';
import { ApiError, emergencyApi } from '../api';
import { readSavedContacts, saveContacts } from '../emergency/savedContacts';

function isOfflineError(error) {
  return !(error instanceof ApiError) || navigator.onLine === false;
}

/**
 * #63: shows the last saved copy straight away, then refreshes it from the API.
 * status: 'loading' | 'fresh' | 'offline' (no connection) | 'error' (the server failed).
 */
export function useEmergencyContacts() {
  const [state, setState] = useState(() => {
    const saved = readSavedContacts();
    return { data: saved?.data ?? null, savedAt: saved?.savedAt ?? null, status: 'loading' };
  });

  useEffect(() => {
    let active = true;
    // #64: only the newest request may change the page, so a slow older one can't undo it.
    let latest = 0;

    function refresh() {
      const request = ++latest;
      emergencyApi
        .getEmergencyContacts()
        .then((data) => {
          if (request !== latest) return;
          const saved = saveContacts(data);
          if (active) setState({ data, savedAt: saved.savedAt, status: 'fresh' });
        })
        .catch((error) => {
          if (request !== latest) return;
          const status = isOfflineError(error) ? 'offline' : 'error';
          if (active) setState((previous) => ({ ...previous, status }));
        });
    }

    // #64 (A4): back on a page left open in another tab or app, pick up any admin edit.
    function refreshWhenShown() {
      if (document.visibilityState === 'visible') refresh();
    }

    // Connection lost while the page is open: say the numbers shown are the saved copy.
    function markOffline() {
      if (active) setState((previous) => ({ ...previous, status: 'offline' }));
    }

    refresh();
    // Back online: pick up any number that changed while the student was offline.
    window.addEventListener('online', refresh);
    window.addEventListener('offline', markOffline);
    document.addEventListener('visibilitychange', refreshWhenShown);
    return () => {
      active = false;
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', markOffline);
      document.removeEventListener('visibilitychange', refreshWhenShown);
    };
  }, []);

  return state;
}
