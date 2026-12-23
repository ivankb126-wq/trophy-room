import { render } from 'preact';
// Only the Latin character sets (with Croatian letters), so the app stays small offline.
import '@fontsource/kalam/latin-400.css';
import '@fontsource/kalam/latin-700.css';
import '@fontsource/kalam/latin-ext-400.css';
import '@fontsource/kalam/latin-ext-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-ext-600.css';
import '@fontsource/inter/latin-ext-700.css';
import './styles.css';
import { App } from './App.tsx';
import { requestPersistence } from './lib/db.ts';
import { loadSavedScroll } from './lib/scroll.ts';
import { getSetting, initStore } from './lib/store.ts';
import { registerOffline } from './lib/update.ts';

void initStore().then(() => {
  // A fresh start opens the screen he was on last time.
  const last = getSetting('lastScreen');
  if ((!location.hash || location.hash === '#/') && last && last.startsWith('#/')) history.replaceState(null, '', last);
  // The app puts the scroll position back itself; the browser would do it too early.
  history.scrollRestoration = 'manual';
  loadSavedScroll();
  render(<App />, document.getElementById('app')!);
  void requestPersistence();
  registerOffline();
});
