/** #63: registers public/sw.js so the Emergency page opens offline. Production builds only. */
export function registerServiceWorker(enabled = import.meta.env.PROD) {
  if (!enabled || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js').catch(() => {
    // Not fatal: the app still works online, only the offline copy is missing.
  });
}
