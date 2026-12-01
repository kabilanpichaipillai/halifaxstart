/*
 * #181: the admin console's API clients, each the in-browser mock or the real backend like
 * src/api/index.js (VITE_USE_MOCK_API). Admin screens import them from here.
 */
import { USE_MOCK_API as useMock } from '../api';
import * as mockSchoolsAdminApi from './mockSchoolsAdminApi';
import * as httpSchoolsAdminApi from './httpSchoolsAdminApi';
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
import * as httpFeedbackAdminApi from './httpFeedbackAdminApi';
import * as mockFeedbackAdminApi from './mockFeedbackAdminApi';

// #160: the backend serves the contract in httpSchoolsAdminApi.js.
export const schoolsAdminApi = useMock ? mockSchoolsAdminApi : httpSchoolsAdminApi;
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
// #49 (A6): the backend serves the contract in httpFeedbackAdminApi.js.
export const feedbackAdminApi = useMock ? mockFeedbackAdminApi : httpFeedbackAdminApi;
// #112 (A5): the backend serves the contract in httpReportsAdminApi.js.
export const reportsAdminApi = useMock ? mockReportsAdminApi : httpReportsAdminApi;
// #52b (A7): the backend serves the contract in httpAssistantAdminApi.js.
export const assistantAdminApi = useMock ? mockAssistantAdminApi : httpAssistantAdminApi;
// #181: the contract constants screens need, so they never import a client file directly.
export { MAX_NAME_LENGTH, MAX_SORT_ORDER, SECTIONS, isDialable, sectionLabel } from './httpEmergencyAdminApi';
export { ORG_TYPES } from './httpOrganisationsAdminApi';
export { REPORT_TABS } from './httpReportsAdminApi';
export {
  CATEGORIES,
  DEADLINE_TYPES,
  MAX_DOCUMENTS,
  MAX_LINKS,
  PRIORITY_GROUPS,
  categoryLabel,
  groupLabel,
} from './httpTasksAdminApi';
