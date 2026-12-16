import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { installGlobalErrorHandlers } from './lib/errorReporting';
import { initSessionLifecycle } from './lib/sessionStore';
import './styles.css';

installGlobalErrorHandlers();

if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.webdriver) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .catch(error => console.warn('[PDFTools] Service worker registration failed.', error));
  });
}

// Purge saved sessions if the browser was closed since the last visit,
// BEFORE any page loads its persisted session state.
initSessionLifecycle()
  .catch(error => console.warn('[PDFTools] Session lifecycle init failed.', error))
  .finally(() => {
    ReactDOM.createRoot(document.getElementById('root')).render(
      <React.StrictMode>
        <ErrorBoundary>
          <HashRouter>
            <App />
          </HashRouter>
        </ErrorBoundary>
      </React.StrictMode>
    );
  });
