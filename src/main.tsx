import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { useUIStore } from './store/useUIStore';

const updateSW = registerSW({
  onNeedRefresh() {
    useUIStore.getState().setPwaUpdateAvailable(true, () => updateSW(true));
  },
  onOfflineReady() {
    useUIStore.getState().pushToast({
      title: 'Offline Mode Ready',
      description: 'KIRANA OS is cached on this device.',
      type: 'info',
    });
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
