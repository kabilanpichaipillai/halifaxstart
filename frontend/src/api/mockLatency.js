/*
 * #180: how long the in-browser mocks wait before answering, so the loading states show as they
 * would against the real backend. None under test, so tests stay fast.
 */
const SIMULATED_MS = 300;

export function latency(ms = SIMULATED_MS) {
  return import.meta.env.MODE === 'test' ? 0 : ms;
}
