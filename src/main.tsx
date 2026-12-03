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
import { initStore } from './lib/store.ts';

void initStore().then(() => {
  render(<App />, document.getElementById('app')!);
  void requestPersistence();
});
