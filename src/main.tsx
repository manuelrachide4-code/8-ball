import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Capture beforeinstallprompt early before React hydrates
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__pwaDeferredPrompt = e as unknown as NonNullable<Window['__pwaDeferredPrompt']>;
});

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
