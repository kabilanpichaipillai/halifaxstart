import * as httpAuthApi from './httpAuthApi';
import * as mockAuthApi from './mockAuthApi';
import * as httpEmergencyApi from './httpEmergencyApi';
import * as mockEmergencyApi from './mockEmergencyApi';
import * as httpOnboardingApi from './httpOnboardingApi';
import * as mockOnboardingApi from './mockOnboardingApi';
import * as mockChecklistApi from './mockChecklistApi';

// The in-browser mocks are the default; set VITE_USE_MOCK_API=false to use the FastAPI backend.
const useMock = import.meta.env.VITE_USE_MOCK_API !== 'false';

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const emergencyApi = useMock ? mockEmergencyApi : httpEmergencyApi;
export const onboardingApi = useMock ? mockOnboardingApi : httpOnboardingApi;
// #17: always the mock until the checklist endpoints exist; it reads the mock onboarding answers,
// so in real mode it doesn't see answers saved to the backend. httpChecklistApi.js has the contract.
export const checklistApi = mockChecklistApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
