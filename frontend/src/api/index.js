import * as httpAuthApi from './httpAuthApi';
import * as mockAuthApi from './mockAuthApi';
import * as httpEmergencyApi from './httpEmergencyApi';
import * as mockEmergencyApi from './mockEmergencyApi';
import * as httpOnboardingApi from './httpOnboardingApi';
import * as mockOnboardingApi from './mockOnboardingApi';
import * as httpChecklistApi from './httpChecklistApi';
import * as mockChecklistApi from './mockChecklistApi';
import * as httpGuideApi from './httpGuideApi';
import * as httpAssistantApi from './httpAssistantApi';
import * as mockAssistantApi from './mockAssistantApi';
import * as httpPlacesApi from './httpPlacesApi';
import * as mockPlacesApi from './mockPlacesApi';
import * as httpNotificationsApi from './httpNotificationsApi';
import * as mockNotificationsApi from './mockNotificationsApi';
import * as httpAddressApi from './httpAddressApi';
import * as mockAddressApi from './mockAddressApi';

// The in-browser mocks are the default; set VITE_USE_MOCK_API=false to use the FastAPI backend.
export const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API !== 'false';
const useMock = USE_MOCK_API;

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const emergencyApi = useMock ? mockEmergencyApi : httpEmergencyApi;
export const onboardingApi = useMock ? mockOnboardingApi : httpOnboardingApi;
// #17/#138: the backend serves the contract in httpChecklistApi.js.
export const checklistApi = useMock ? mockChecklistApi : httpChecklistApi;
// #23/#24: always the backend (contract in httpGuideApi.js); the guide has no in-browser mock, so
// its content lives only in backend/app/seed/data/guides.json.
export const guideApi = httpGuideApi;
// #170: the backend keeps the conversation (contract in httpAssistantApi.js).
export const assistantApi = useMock ? mockAssistantApi : httpAssistantApi;
// #57/#55: GET /api/v1/places/{id} (contract in httpPlacesApi.js).
export const placesApi = useMock ? mockPlacesApi : httpPlacesApi;
// #185: the backend serves the contract in httpNotificationsApi.js.
export const notificationsApi = useMock ? mockNotificationsApi : httpNotificationsApi;
// #15: the backend serves the contract in httpAddressApi.js.
export const addressApi = useMock ? mockAddressApi : httpAddressApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
// #181: the contract constants screens need, so they never import a client file directly.
export { MOCK_GOOGLE_ACCOUNTS, MOCK_GOOGLE_PATH } from './mockAuthApi';
