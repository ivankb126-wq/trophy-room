import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { TitlesFile } from './shared/psn-types.ts';
import { TabBar, type MainTab } from './components/ui.tsx';
import { loadTitles } from './lib/data.ts';
import { loadGuideIndex } from './lib/guides.ts';
import { GamePage } from './pages/GamePage.tsx';
import { GamesPage } from './pages/GamesPage.tsx';
import { RenewTokenPage } from './pages/RenewTokenPage.tsx';
import { SearchPage } from './pages/SearchPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { UpNextPage } from './pages/UpNextPage.tsx';

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: TitlesFile };

export type Route =
  | { name: 'games' }
  | { name: 'game'; slug: string; tab?: string; sub: string[] }
  | { name: 'settings' }
  | { name: 'renew-token' }
  | { name: 'up-next' }
  | { name: 'search' };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  switch (parts[0]) {
    case 'game':
      return parts[1] ? { name: 'game', slug: parts[1], tab: parts[2], sub: parts.slice(3) } : { name: 'games' };
    case 'settings':
    case 'renew-token':
    case 'up-next':
    case 'search':
      return { name: parts[0] };
    default:
      return { name: 'games' };
  }
}

// Scroll position per screen, so "back" returns to the same spot in the list.
const scrollMemory = new Map<string, number>();
const screenKey = (hash: string) => {
  const r = parseRoute(hash);
  return r.name === 'game' ? `game/${r.slug}/${r.tab ?? ''}/${r.sub[0] ?? ''}` : r.name;
};

function useHash(): string {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    let current = location.hash;
    const onChange = () => {
      scrollMemory.set(screenKey(current), window.scrollY);
      current = location.hash;
      setHash(current);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  useLayoutEffect(() => {
    window.scrollTo(0, scrollMemory.get(screenKey(hash)) ?? 0);
  }, [hash]);
  return hash;
}

export function App() {
  const route = parseRoute(useHash());
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  useEffect(() => {
    Promise.all([loadTitles(), loadGuideIndex()])
      .then(([data]) => data)
      .then((data) => setLoad({ state: 'ready', data }))
      .catch((err: Error) => setLoad({ state: 'error', message: err.message }));
  }, []);

  const data = load.state === 'ready' ? load.data : null;
  const tab: MainTab | null =
    route.name === 'games' || route.name === 'game' ? 'games' : route.name === 'up-next' || route.name === 'search' ? route.name : null;

  let page;
  if (route.name === 'renew-token') page = <RenewTokenPage />;
  else if (route.name === 'settings') page = <SettingsPage data={data} />;
  else if (load.state === 'loading') page = <main class="page empty">Loading trophies...</main>;
  else if (load.state === 'error')
    page = (
      <main class="page empty">
        <p>Could not load the trophy data ({load.message}).</p>
        <p>Check your connection. If you just set things up, the first sync may still be running. Try again in a few minutes.</p>
      </main>
    );
  else if (route.name === 'game') page = <GamePage data={load.data} slug={route.slug} tab={route.tab} sub={route.sub} />;
  else if (route.name === 'up-next') page = <UpNextPage data={load.data} />;
  else if (route.name === 'search') page = <SearchPage data={load.data} />;
  else page = <GamesPage data={load.data} />;

  return (
    <>
      {page}
      {route.name === 'renew-token' ? null : <TabBar current={tab} />}
    </>
  );
}
