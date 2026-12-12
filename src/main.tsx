/// <reference types="vite/client" />
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { enforceHttpsInBrowser } from './utils/urlValidation';

// Upgrade plain HTTP to HTTPS on live non-local domains
enforceHttpsInBrowser();

// Register Workbox Service Worker via vite-plugin-pwa (supports offline & standalone install)
if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegistered(registration) {
      if (registration) {
        registration.update().catch(() => {});
      }
    },
    onRegisterError(err) {
      console.warn('PWA Service Worker registration warning:', err);
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
