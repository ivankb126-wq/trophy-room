import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Guide } from '../shared/guide-types.ts';
import type { GameTrophiesFile, TitlesFile } from '../shared/psn-types.ts';
import { loadGameTrophies } from '../lib/data.ts';
import { allGuideEntries, loadGuide } from '../lib/guides.ts';
import { matches, normalizeText } from '../lib/search.ts';
import { sectionName } from '../lib/guide-progress.ts';
import { getSetting, manualTicksFor, useStore } from '../lib/store.ts';


interface Result {
  key: string;
  title: string;
  detail: string;
  href: string;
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

  const names = new Map(data.games.map((g) => [g.slug, g.name]));
  const showSpoilers = getSetting('showSpoilers');

  const results = useMemo(() => {
    const q = query.trim();
    const out = { trophies: [] as Result[], items: [] as Result[], chapters: [] as Result[] };
    if (normalizeText(q).length < 2) return out;

    for (const { slug, guide } of guides) {
      const game = names.get(slug) ?? guide.title;
      for (const s of guide.sections) {
        const title = sectionName(guide, s);
        if (matches(title, q)) out.chapters.push({ key: `${slug}/${s.id}`, title, detail: game, href: `#/game/${slug}/chapters/${s.id}` });
        for (const i of s.items) {
          if (matches(`${i.name} ${i.category ?? ''} ${i.where ?? ''} ${i.choice?.pick ?? ''}`, q)) {
            out.items.push({ key: `${slug}/${i.id}`, title: i.name, detail: `${game} · ${title}`, href: `#/game/${slug}/chapters/${s.id}/${i.id}` });
          }
        }
      }
    }
    for (const { slug, name, file } of files) {
      const manual = manualTicksFor(file.npCommunicationId);
      for (const t of file.trophies) {
        const secret = t.hidden && !t.earned && !manual.has(t.id) && !showSpoilers;
        if (secret) continue;
        if (matches(`${t.name} ${t.detail}`, q)) {
          out.trophies.push({ key: `${slug}/${t.id}`, title: t.name, detail: `${name} · ${t.grade}${t.earned ? ' · earned' : ''}`, href: `#/game/${slug}/trophies/${t.id}` });
        }
      }
    }
    return out;
  }, [query, guides, files, showSpoilers]);

  const groups: [string, Result[]][] = [
    ['Trophies', results.trophies],
    ['Collectibles and steps', results.items],
    ['Chapters', results.chapters],
  ];
  const any = groups.some(([, r]) => r.length);
  const searching = normalizeText(query).length >= 2;

  return (
    <main class="page has-tabbar">
      <h1 class="app-title">Search</h1>
      <input
        ref={input}
        class="search-input"
        type="search"
        placeholder="Trophy, collectible or chapter"
        value={query}
        enterKeyHint="search"
        autocomplete="off"
        onInput={(e) => {
          lastQuery = e.currentTarget.value;
          setQuery(lastQuery);
        }}
      />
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
