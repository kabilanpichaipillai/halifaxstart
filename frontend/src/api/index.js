import * as httpAuthApi from './httpAuthApi';
import * as mockAuthApi from './mockAuthApi';
import * as httpEmergencyApi from './httpEmergencyApi';
import * as mockEmergencyApi from './mockEmergencyApi';
import * as mockOnboardingApi from './mockOnboardingApi';
import * as mockChecklistApi from './mockChecklistApi';
import * as mockSchoolsAdminApi from './mockSchoolsAdminApi';

// The mock is the default until the FastAPI auth endpoints exist; set VITE_USE_MOCK_API=false to use them.
const useMock = import.meta.env.VITE_USE_MOCK_API !== 'false';

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const emergencyApi = useMock ? mockEmergencyApi : httpEmergencyApi;
// #13: the onboarding endpoints don't exist on the backend yet, so this is always the mock for now.
export const onboardingApi = mockOnboardingApi;
// #17: always the mock too, since it reads the mock onboarding answers. httpChecklistApi.js has the contract.
export const checklistApi = mockChecklistApi;
// #113: the admin Schools endpoints don't exist on the backend yet, so this is always the mock for now.
export const schoolsAdminApi = mockSchoolsAdminApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
