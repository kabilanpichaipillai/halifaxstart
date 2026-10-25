import * as httpAuthApi from './httpAuthApi';
import * as mockAuthApi from './mockAuthApi';
import * as httpEmergencyApi from './httpEmergencyApi';
import * as mockEmergencyApi from './mockEmergencyApi';
import * as httpOnboardingApi from './httpOnboardingApi';
import * as mockOnboardingApi from './mockOnboardingApi';
import * as mockChecklistApi from './mockChecklistApi';
import * as mockSchoolsAdminApi from './mockSchoolsAdminApi';

// The in-browser mocks are the default; set VITE_USE_MOCK_API=false to use the FastAPI backend.
export const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API !== 'false';
const useMock = USE_MOCK_API;

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const emergencyApi = useMock ? mockEmergencyApi : httpEmergencyApi;
export const onboardingApi = useMock ? mockOnboardingApi : httpOnboardingApi;
// #17: always the mock until the checklist endpoints exist; it reads the mock onboarding answers,
// so in real mode it doesn't see answers saved to the backend. httpChecklistApi.js has the contract.
export const checklistApi = mockChecklistApi;
// #113: the admin Schools endpoints don't exist on the backend yet, so this is always the mock for now.
export const schoolsAdminApi = mockSchoolsAdminApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
