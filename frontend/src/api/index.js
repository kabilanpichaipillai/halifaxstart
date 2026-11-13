import * as httpAuthApi from './httpAuthApi';
import * as mockAuthApi from './mockAuthApi';
import * as httpEmergencyApi from './httpEmergencyApi';
import * as mockEmergencyApi from './mockEmergencyApi';
import * as httpOnboardingApi from './httpOnboardingApi';
import * as mockOnboardingApi from './mockOnboardingApi';
import * as httpChecklistApi from './httpChecklistApi';
import * as mockChecklistApi from './mockChecklistApi';
import * as mockSchoolsAdminApi from './mockSchoolsAdminApi';
import * as httpSchoolsAdminApi from './httpSchoolsAdminApi';
import * as mockOrganisationsAdminApi from './mockOrganisationsAdminApi';
import * as mockAssistantApi from './mockAssistantApi';
import * as mockPlacesApi from './mockPlacesApi';
import { USE_MOCK_API } from './mode';

export { USE_MOCK_API };
const useMock = USE_MOCK_API;

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const emergencyApi = useMock ? mockEmergencyApi : httpEmergencyApi;
export const onboardingApi = useMock ? mockOnboardingApi : httpOnboardingApi;
// #17/#138: the backend serves the contract in httpChecklistApi.js.
export const checklistApi = useMock ? mockChecklistApi : httpChecklistApi;
// #160: the backend serves the contract in httpSchoolsAdminApi.js.
export const schoolsAdminApi = useMock ? mockSchoolsAdminApi : httpSchoolsAdminApi;
// #114: always the in-browser stand-in until the backend has organisations. The contract is in httpOrganisationsAdminApi.js; switch to `useMock ? mock… : http…` once it is served.
export const organisationsAdminApi = mockOrganisationsAdminApi;
// #57: always the in-browser stand-ins until the backend has the assistant (F5.x: #47, #46, #52)
// and a places endpoint. Their contracts are in httpAssistantApi.js and httpPlacesApi.js; switch
// these two lines to `useMock ? mock… : http…` once the backend serves them.
export const assistantApi = mockAssistantApi;
export const placesApi = mockPlacesApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
