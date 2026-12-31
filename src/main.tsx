import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

document.title = 'LATRL - Think and build in threads';

if ('serviceWorker' in navigator) {
  let reloadedForSw = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloadedForSw) {
      reloadedForSw = true;
      window.location.reload();
    }
  });
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      for (const reg of regs) {
        reg.update().catch(() => {});
      }
    })
    .catch(() => {});
}

createRoot(document.getElementById('root')!).render(<App />);
