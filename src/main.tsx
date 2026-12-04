import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW() {
      // Service worker registered for offline caching and phone notifications
    },
    onRegisterError() {
      // Silently ignore in restricted preview frames
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
