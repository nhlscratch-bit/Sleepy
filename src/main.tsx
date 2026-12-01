import '@fontsource-variable/bricolage-grotesque/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/app.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Debug handle for automated checks: only with ?debug in the URL.
if (new URLSearchParams(location.search).has('debug')) {
  Promise.all([import('./audio/engine'), import('./state/store')]).then(([e, s]) => {
    (window as unknown as Record<string, unknown>).__sleepy = { engine: e.engine, useApp: s.useApp };
  });
}
