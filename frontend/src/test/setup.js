import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { resetMockAuth } from '../api/mockAuthApi';

beforeEach(() => {
  // The mock API logs "email sent" lines; keep test output clean.
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  resetMockAuth();
  localStorage.clear();
  sessionStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
