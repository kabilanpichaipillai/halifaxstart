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

    function refresh() {
      emergencyApi
        .getEmergencyContacts()
        .then((data) => {
          const saved = saveContacts(data);
          if (active) setState({ data, savedAt: saved.savedAt, status: 'fresh' });
        })
        .catch((error) => {
          const status = isOfflineError(error) ? 'offline' : 'error';
          if (active) setState((previous) => ({ ...previous, status }));
        });
    }

    // Connection lost while the page is open: say the numbers shown are the saved copy.
    function markOffline() {
      if (active) setState((previous) => ({ ...previous, status: 'offline' }));
    }

    refresh();
    // Back online: pick up any number that changed while the student was offline.
    window.addEventListener('online', refresh);
    window.addEventListener('offline', markOffline);
    return () => {
      active = false;
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', markOffline);
    };
  }, []);

  return state;
}
