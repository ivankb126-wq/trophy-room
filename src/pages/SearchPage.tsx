import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Guide } from '../shared/guide-types.ts';
import type { GameTrophiesFile, TitlesFile } from '../shared/psn-types.ts';
import { SearchBox } from '../components/ui.tsx';
import { loadGameTrophies } from '../lib/data.ts';
import { allGuideEntries, loadGuide } from '../lib/guides.ts';
import { findGames, matchesInGame, normalizeText, searchable, type Searchable } from '../lib/search.ts';
import { sectionName } from '../lib/guide-progress.ts';
import { getSetting, manualTicksFor, useStore } from '../lib/store.ts';


interface Result {
  key: string;
  title: string;
  detail: string;
  href: string;
}

interface Entry {
  kind: 'trophy' | 'item' | 'chapter';
  game: Searchable;
  text: Searchable;
  result: Result;
}

const LIMIT = 40;
let lastQuery = '';

export function SearchPage({ data }: { data: TitlesFile }) {
  useStore();
  const [query, setQuery] = useState(lastQuery);
  const [guides, setGuides] = useState<{ slug: string; guide: Guide }[]>([]);
  const [files, setFiles] = useState<{ slug: string; name: string; file: GameTrophiesFile }[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!lastQuery) input.current?.focus();
    let alive = true;
    const names = new Map(data.games.map((g) => [g.slug, g.name]));
    Promise.allSettled(allGuideEntries().map((e) => loadGuide(e.slug).then((guide) => ({ slug: e.slug, guide })))).then((r) => {
      if (alive) setGuides(r.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])));
    });
    const games = data.games.filter((g) => g.npCommunicationId);
    Promise.allSettled(games.map((g) => loadGameTrophies(g.npCommunicationId!).then((file) => ({ slug: g.slug, name: names.get(g.slug)!, file })))).then(
      (r) => {
        if (alive) setFiles(r.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])));
      },
    );
    return () => {
      alive = false;
    };
  }, [data]);

  const search = (text: string) => {
    lastQuery = text;
    setQuery(text);
  };

  const names = new Map(data.games.map((g) => [g.slug, g.name]));
  const showSpoilers = getSetting('showSpoilers');

  // Everything that can be found, prepared once so typing stays quick.
  const entries = useMemo(() => {
    const out: Entry[] = [];
    for (const { slug, guide } of guides) {
      const name = names.get(slug) ?? guide.title;
      const game = searchable(name);
      for (const s of guide.sections) {
        const title = sectionName(guide, s);
        out.push({ kind: 'chapter', game, text: searchable(title), result: { key: `${slug}/${s.id}`, title, detail: name, href: `#/game/${slug}/chapters/${s.id}` } });
        for (const i of s.items) {
          out.push({
            kind: 'item',
            game,
            text: searchable(`${i.name} ${i.category ?? ''}`, `${i.where ?? ''} ${i.choice?.pick ?? ''}`),
            result: { key: `${slug}/${i.id}`, title: i.name, detail: `${name} · ${title}`, href: `#/game/${slug}/chapters/${s.id}/${i.id}` },
          });
        }
      }
    }
    for (const { slug, name, file } of files) {
      const manual = manualTicksFor(file.npCommunicationId);
      const game = searchable(name);
      for (const t of file.trophies) {
        const secret = t.hidden && !t.earned && !manual.has(t.id) && !showSpoilers;
        if (secret) continue;
        out.push({
          kind: 'trophy',
          game,
          text: searchable(t.name, t.detail),
          result: { key: `${slug}/${t.id}`, title: t.name, detail: `${name} · ${t.grade}${t.earned ? ' · earned' : ''}`, href: `#/game/${slug}/trophies/${t.id}` },
        });
      }
    }
    return out;
  }, [guides, files, showSpoilers, data]);

  const results = useMemo(() => {
    const q = query.trim();
    const none = { games: [] as Result[], trophies: [] as Result[], items: [] as Result[], chapters: [] as Result[] };
    if (normalizeText(q).length < 2) return none;

    const games = (guess: boolean) => findGames(data.games, q, guess).map((g) => ({ key: g.slug, title: g.name, detail: 'open the game', href: `#/game/${g.slug}` }));
    const pick = (loose: boolean) => {
      const of = (kind: Entry['kind']) => entries.filter((e) => e.kind === kind && matchesInGame(e.text, e.game, q, loose)).map((e) => e.result);
      return { trophies: of('trophy'), items: of('item'), chapters: of('chapter') };
    };
    // Small typing mistakes only count when nothing fits exactly, and a guess at the game comes last.
    const any = (r: ReturnType<typeof pick>) => r.trophies.length + r.items.length + r.chapters.length > 0;
    let found = pick(false);
    if (!any(found) && !games(false).length) found = pick(true);
    return { games: games(!any(found)), ...found };
  }, [query, entries, data]);

  const groups: [string, Result[]][] = [
    ['Games', results.games],
    ['Trophies', results.trophies],
    ['Collectibles and steps', results.items],
    ['Chapters', results.chapters],
  ];
  const any = groups.some(([, r]) => r.length);
  const searching = normalizeText(query).length >= 2;

  return (
    <main class="page has-tabbar">
      <h1 class="app-title">Search</h1>
      <SearchBox inputRef={input} label="Search" placeholder="Game, trophy or collectible" value={query} onSearch={search} />
      {!searching ? (
        <p class="section-note">
          Searches the trophies of all {data.games.length} games and every guide. Hidden trophies you have not earned stay out of the results
          unless spoilers are on in Settings.
        </p>
      ) : !any ? (
        <p class="empty">Nothing found for "{query}".</p>
      ) : (
        groups
          .filter(([, r]) => r.length)
          .map(([title, r]) => (
            <section key={title}>
              <h2 class="group-title">
                {title} <span class="small">{r.length > LIMIT ? `first ${LIMIT} of ${r.length}` : r.length}</span>
              </h2>
              <ul class="result-list">
                {r.slice(0, LIMIT).map((x) => (
                  <li key={x.key}>
                    <a href={x.href}>
                      <span class="result-title">{x.title}</span>
                      <span class="result-detail">{x.detail}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))
      )}
    </main>
  );
}
