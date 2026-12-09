import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { API_BASE } from './api.js';
import { ToastProvider } from './hooks.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    // El service worker recibe la ruta de la API por query string (es un archivo estático).
    const sw = `${import.meta.env.BASE_URL}sw.js?api=${encodeURIComponent(API_BASE)}`;
    navigator.serviceWorker.register(sw, { scope: import.meta.env.BASE_URL });
  });
}
