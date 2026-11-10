// The in-browser mocks are the default; set VITE_USE_MOCK_API=false to use the FastAPI backend.
// Its own module so a stand-in (mockAssistantApi.js) can check it without importing ./index.
export const USE_MOCK_API = import.meta.env.VITE_USE_MOCK_API !== 'false';
