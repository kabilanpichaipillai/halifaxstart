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
import * as httpGuideApi from './httpGuideApi';
import * as mockOrganisationsAdminApi from './mockOrganisationsAdminApi';
import * as httpOrganisationsAdminApi from './httpOrganisationsAdminApi';
import * as mockTasksAdminApi from './mockTasksAdminApi';
import * as httpTasksAdminApi from './httpTasksAdminApi';
import * as mockEmergencyAdminApi from './mockEmergencyAdminApi';
import * as httpEmergencyAdminApi from './httpEmergencyAdminApi';
import * as httpReportsAdminApi from './httpReportsAdminApi';
import * as mockReportsAdminApi from './mockReportsAdminApi';
import * as httpAssistantAdminApi from './httpAssistantAdminApi';
import * as mockAssistantAdminApi from './mockAssistantAdminApi';
import * as mockConsulatesAdminApi from './mockConsulatesAdminApi';
import * as httpConsulatesAdminApi from './httpConsulatesAdminApi';
import * as mockPlacesAdminApi from './mockPlacesAdminApi';
import * as httpPlacesAdminApi from './httpPlacesAdminApi';
import * as mockGuidesAdminApi from './mockGuidesAdminApi';
import * as httpGuidesAdminApi from './httpGuidesAdminApi';
import * as httpAssistantApi from './httpAssistantApi';
import * as mockAssistantApi from './mockAssistantApi';
import * as httpPlacesApi from './httpPlacesApi';
import * as mockPlacesApi from './mockPlacesApi';
import * as httpNotificationsApi from './httpNotificationsApi';
import * as mockNotificationsApi from './mockNotificationsApi';
import * as httpFeedbackAdminApi from './httpFeedbackAdminApi';
import * as mockFeedbackAdminApi from './mockFeedbackAdminApi';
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
// #160: the backend serves the contract in httpSchoolsAdminApi.js.
export const schoolsAdminApi = useMock ? mockSchoolsAdminApi : httpSchoolsAdminApi;
// #23/#24: always the backend (contract in httpGuideApi.js); the guide has no in-browser mock, so
// its content lives only in backend/app/seed/data/guides.json.
export const guideApi = httpGuideApi;
// #114: the backend serves the contract in httpOrganisationsAdminApi.js.
export const organisationsAdminApi = useMock ? mockOrganisationsAdminApi : httpOrganisationsAdminApi;
// #121: the backend serves the contract in httpTasksAdminApi.js.
export const tasksAdminApi = useMock ? mockTasksAdminApi : httpTasksAdminApi;
// #162: the backend serves the contract in httpEmergencyAdminApi.js.
export const emergencyAdminApi = useMock ? mockEmergencyAdminApi : httpEmergencyAdminApi;
// #64 (A4): the backend serves the contract in httpConsulatesAdminApi.js.
export const consulatesAdminApi = useMock ? mockConsulatesAdminApi : httpConsulatesAdminApi;
// #56 (A2): the backend serves the contract in httpPlacesAdminApi.js.
export const placesAdminApi = useMock ? mockPlacesAdminApi : httpPlacesAdminApi;
// #110/#23b (A9): the backend serves the contract in httpGuidesAdminApi.js.
export const guidesAdminApi = useMock ? mockGuidesAdminApi : httpGuidesAdminApi;
// #170: the backend keeps the conversation (contract in httpAssistantApi.js).
export const assistantApi = useMock ? mockAssistantApi : httpAssistantApi;
// #57/#55: GET /api/v1/places/{id} (contract in httpPlacesApi.js).
export const placesApi = useMock ? mockPlacesApi : httpPlacesApi;
// #185: the backend serves the contract in httpNotificationsApi.js.
export const notificationsApi = useMock ? mockNotificationsApi : httpNotificationsApi;
// #49 (A6): the backend serves the contract in httpFeedbackAdminApi.js.
export const feedbackAdminApi = useMock ? mockFeedbackAdminApi : httpFeedbackAdminApi;
// #15: the backend serves the contract in httpAddressApi.js.
export const addressApi = useMock ? mockAddressApi : httpAddressApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
// #112 (A5): the backend serves the contract in httpReportsAdminApi.js.
export const reportsAdminApi = useMock ? mockReportsAdminApi : httpReportsAdminApi;
// #52b (A7): the backend serves the contract in httpAssistantAdminApi.js.
export const assistantAdminApi = useMock ? mockAssistantAdminApi : httpAssistantAdminApi;
