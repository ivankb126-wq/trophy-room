import { useEffect, useState } from 'preact/hooks';
import type { TitlesFile } from './shared/psn-types.ts';
import { GamesPage } from './pages/GamesPage.tsx';
import { RenewTokenPage } from './pages/RenewTokenPage.tsx';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: TitlesFile };

function useHashRoute(): string {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash.replace(/^#\/?/, '');
}

export function App() {
  const route = useHashRoute();
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/psn/titles.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<TitlesFile>;
      })
      .then((data) => setLoad({ state: 'ready', data }))
      .catch((err: Error) => setLoad({ state: 'error', message: err.message }));
  }, []);

  if (route === 'renew-token') return <RenewTokenPage />;

  if (load.state === 'loading') return <div class="page empty">Loading trophies...</div>;
  if (load.state === 'error') {
    return (
      <div class="page empty">
        <p>Could not load the trophy data ({load.message}).</p>
        <p>If you just set things up, the first sync may still be running. Try again in a few minutes.</p>
      </div>
    );
  }
  return <GamesPage data={load.data} />;
}
