import { render } from 'preact';
import { App } from './app/App.tsx';
import './styles/app.css';

render(<App />, document.getElementById('app') as HTMLElement);

// Offline support for the built site (not during development, where it would serve stale files).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline support is optional; the site works without it.
    });
  });
}
