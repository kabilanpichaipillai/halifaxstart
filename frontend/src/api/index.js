import * as httpAuthApi from './httpAuthApi';
import * as mockAuthApi from './mockAuthApi';
import * as httpEmergencyApi from './httpEmergencyApi';
import * as mockEmergencyApi from './mockEmergencyApi';

// The mock is the default until the FastAPI auth endpoints exist; set VITE_USE_MOCK_API=false to use them.
const useMock = import.meta.env.VITE_USE_MOCK_API !== 'false';

export const authApi = useMock ? mockAuthApi : httpAuthApi;
export const emergencyApi = useMock ? mockEmergencyApi : httpEmergencyApi;
export { ApiError } from './ApiError';
export { RESEND_COOLDOWN_SECONDS } from './constants';
