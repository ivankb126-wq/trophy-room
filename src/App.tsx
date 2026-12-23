import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { TitlesFile } from './shared/psn-types.ts';
import { TabBar, type MainTab } from './components/ui.tsx';
import { forgetTrophies, loadTitles } from './lib/data.ts';
import { loadGuideIndex } from './lib/guides.ts';
import { isFinishedGame } from './lib/games.ts';
import { noteScreen } from './lib/nav.ts';
import { rememberScroll, restoreScroll, saveScroll } from './lib/scroll.ts';
import { getCurrentSection, getLastTab, getSetting, isPinned, setPinned, setSetting } from './lib/store.ts';
import { newVersionAvailable } from './lib/update.ts';
import { GamePage } from './pages/GamePage.tsx';
import { GamesPage } from './pages/GamesPage.tsx';
import { RenewTokenPage } from './pages/RenewTokenPage.tsx';
import { SearchPage } from './pages/SearchPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { UpNextPage } from './pages/UpNextPage.tsx';

const REFRESH_AFTER_MS = 60_000;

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

// Name of a screen for its scroll position. A bare game link counts as the tab and chapter it opens.
const screenKey = (hash: string) => {
  const r = parseRoute(hash);
  if (r.name !== 'game') return r.name;
  const tab = r.tab ?? getLastTab(r.slug) ?? '';
  return `game/${r.slug}/${tab}/${r.sub[0] ?? (tab === 'chapters' ? getCurrentSection(r.slug) : undefined) ?? ''}`;
};

function useHash(): string {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    let current = location.hash;
    noteScreen(current);
    const onChange = () => {
      rememberScroll(screenKey(current));
      current = location.hash;
      noteScreen(current);
      setHash(current);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveScroll(screenKey(current));
    };
    window.addEventListener('hashchange', onChange);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('hashchange', onChange);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);
  useLayoutEffect(() => {
    const r = parseRoute(hash);
    // A link to one guide card scrolls to that card itself.
    if (r.name === 'game' && r.tab === 'chapters' && r.sub[1]) window.scrollTo(0, 0);
    else restoreScroll(screenKey(hash));
  }, [hash]);
  useEffect(() => {
    // Remember the screen, but not a single item from a link (it may be done by next time).
    const r = parseRoute(hash);
    const keep =
      r.name === 'game'
        ? `#/game/${[r.slug, r.tab, r.sub[0]].filter(Boolean).map((p) => encodeURIComponent(p!)).join('/')}`
        : hash && !hash.startsWith('#/renew-token')
          ? hash
          : '#/';
    if (getSetting('lastScreen') !== keep) setSetting('lastScreen', keep);
  }, [hash]);
  return hash;
}

/** On iPhone, Safari and the Home Screen app keep separate ticks. Say so when the site is opened in Safari. */
function SafariNote() {
  const inSafari = (navigator as Navigator & { standalone?: boolean }).standalone === false;
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem('safariNoteHidden') === '1';
    } catch {
      return false;
    }
  });
  if (!inSafari || hidden) return null;
  return (
    <div class="safari-note" role="note">
      <p>
        <b>You are in Safari.</b> Ticks made here are saved separately from the Trophy Room app on your Home Screen. Open Trophy Room from your Home Screen
        to keep everything in one place.
      </p>
      <button
        type="button"
        class="link-button"
        onClick={() => {
          try {
            sessionStorage.setItem('safariNoteHidden', '1');
          } catch {
            // Private mode: just hide it for now.
          }
          setHidden(true);
        }}
      >
        Hide
      </button>
    </div>
  );
}

/** "New version ready" banner: checked at start and whenever the app comes back to the front. */
function UpdateBanner() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) newVersionAvailable().then((yes) => yes && setReady(true), () => undefined);
    };
    const first = setTimeout(check, 3000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(first);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  if (!ready) return null;
  return (
    <div class="update-banner" role="status">
      <p>A new version of Trophy Room is ready.</p>
      <button type="button" class="button-done" onClick={() => location.reload()}>
        Update now
      </button>
    </div>
  );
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

  // Back from the background: fetch the trophies again, so a sync that ran meanwhile shows up.
  const shown = useRef<TitlesFile | null>(null);
  shown.current = load.state === 'ready' ? load.data : null;
  useEffect(() => {
    let last = Date.now();
    const check = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - last < REFRESH_AFTER_MS) return;
      last = Date.now();
      Promise.all([loadTitles(), loadGuideIndex()]).then(
        ([data]) => {
          const old = shown.current;
          if (old && old.syncedAt === data.syncedAt && old.status.attemptedAt === data.status.attemptedAt) return;
          forgetTrophies();
          setLoad({ state: 'ready', data });
        },
        () => undefined,
      );
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  const data = load.state === 'ready' ? load.data : null;

  // A game whose platinum has synced is done: take it out of "Playing now".
  useEffect(() => {
    for (const g of data?.games ?? []) if (isFinishedGame(g) && isPinned(g.slug)) setPinned(g.slug, false);
  }, [data]);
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
      <UpdateBanner />
      {route.name === 'games' ? <SafariNote /> : null}
      {page}
      {route.name === 'renew-token' ? null : <TabBar current={tab} />}
    </>
  );
}
