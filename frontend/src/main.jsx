import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App, { ROUTER_FUTURE_FLAGS } from './App';
import { AuthProvider } from './auth/AuthContext';
import '@fontsource-variable/lexend';
import '@fontsource-variable/montserrat';
import './styles.css';
import { registerServiceWorker } from './serviceWorker';

registerServiceWorker();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter future={ROUTER_FUTURE_FLAGS}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
