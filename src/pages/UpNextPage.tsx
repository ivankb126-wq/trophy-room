import { useEffect, useState } from 'preact/hooks';
import type { Guide } from '../shared/guide-types.ts';
import type { GameTrophiesFile, TitlesFile, TrackedGame, TrophyInfo } from '../shared/psn-types.ts';
import { Cover } from '../components/ui.tsx';
import { loadGameTrophies } from '../lib/data.ts';
import { makeLookup } from '../lib/game-context.ts';
import { collectibleGroups, firstUnfinishedSection, guideProgress, isDone, itemStatus, openMissables, sectionName } from '../lib/guide-progress.ts';
import { hasData, hasPlatinum } from '../lib/games.ts';
import { allGuideEntries, loadGuide } from '../lib/guides.ts';
import { getCurrentSection, getSetting, isStepTicked, manualTicksFor, setCurrentSection, useStore } from '../lib/store.ts';

/** Base-game trophies still missing, without the platinum (it comes by itself). */
export function missingForPlatinum(file: GameTrophiesFile, manualIds: Set<number>): TrophyInfo[] {
  return file.trophies.filter((t) => t.groupId === 'default' && t.grade !== 'platinum' && !t.earned && !manualIds.has(t.id));
}

export function UpNextPage({ data }: { data: TitlesFile }) {
  useStore();
  const [guides, setGuides] = useState<Map<string, Guide>>(new Map());
  const [files, setFiles] = useState<Map<string, GameTrophiesFile>>(new Map());
  const [loading, setLoading] = useState(true);

  const gamesBySlug = new Map(data.games.map((g) => [g.slug, g]));
  const allGuided = allGuideEntries().filter((e) => gamesBySlug.has(e.slug));
  const pinnedSlugs = getSetting('pinnedGames');
  const [showAll, setShowAll] = useState(false);
  const pinnedGuided = pinnedSlugs.map((s) => allGuided.find((e) => e.slug === s)).filter((e): e is (typeof allGuided)[number] => Boolean(e));
  // With games pinned, the missables and cleanup lists only show those games (unless he asks for all).
  const guided = pinnedGuided.length && !showAll ? pinnedGuided : allGuided;
  const candidates = data.games.filter((g) => hasData(g) && !hasPlatinum(g) && (g.defined?.platinum ?? 0) > 0);

  useEffect(() => {
    let alive = true;
    const guideJobs = allGuided.map((e) => loadGuide(e.slug).then((g) => [e.slug, g] as const));
    const fileJobs = data.games
      .filter((g) => g.npCommunicationId && (candidates.includes(g) || allGuided.some((e) => e.slug === g.slug)))
      .map((g) => loadGameTrophies(g.npCommunicationId!).then((f) => [g.npCommunicationId!, f] as const));
    Promise.allSettled([...guideJobs, ...fileJobs]).then((results) => {
      if (!alive) return;
      const gMap = new Map<string, Guide>();
      const fMap = new Map<string, GameTrophiesFile>();
      results.forEach((r, i) => {
        if (r.status !== 'fulfilled') return;
        if (i < guideJobs.length) gMap.set(r.value[0], r.value[1] as Guide);
        else fMap.set(r.value[0], r.value[1] as GameTrophiesFile);
      });
      setGuides(gMap);
      setFiles(fMap);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [data]);

  const showSpoilers = getSetting('showSpoilers');
  const lookupFor = (game: TrackedGame, guide?: Guide) => {
    const file = game.npCommunicationId ? files.get(game.npCommunicationId) : undefined;
    return makeLookup(game.slug, game.npCommunicationId, new Map((file?.trophies ?? []).map((t) => [t.id, t])), guide);
  };

  // Games 1 to 3 trophies away from the platinum.
  const close = candidates
    .map((game) => {
      const file = game.npCommunicationId ? files.get(game.npCommunicationId) : undefined;
      const manual = new Set(game.npCommunicationId ? manualTicksFor(game.npCommunicationId).keys() : []);
      return { game, missing: file ? missingForPlatinum(file, manual) : null };
    })
    .filter((x): x is { game: TrackedGame; missing: TrophyInfo[] } => Boolean(x.missing && x.missing.length >= 1 && x.missing.length <= 3))
    .sort((a, b) => a.missing.length - b.missing.length);

  return (
    <main class="page has-tabbar">
      <h1 class="app-title">Up next</h1>
      <p class="subtitle">What to do in your next session.</p>

      {pinnedGuided.length ? (
        <p class="section-note">
          {showAll ? 'Showing every game. ' : 'Showing the games you pinned. '}
          <button type="button" class="link-button" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Only pinned games' : `Show all ${allGuided.length} games`}
          </button>
        </p>
      ) : (
        <p class="section-note">Tip: pin the games you are playing (the pin at the top of a game page) and this page shows only those.</p>
      )}

      <h2 class="section-title">Missables coming up</h2>
      {!guided.length ? (
        <p class="section-note">No game has a guide yet. Missables show here once a guide is added.</p>
      ) : (
        guided.map((entry) => {
          const game = gamesBySlug.get(entry.slug)!;
          const guide = guides.get(entry.slug);
          if (!guide) return loading ? null : <p key={entry.slug} class="section-note">Could not load the guide for {game.name}.</p>;
          const lookup = lookupFor(game, guide);
          const currentId = getCurrentSection(entry.slug);
          const section = guide.sections.find((s) => s.id === currentId) ?? firstUnfinishedSection(guide, lookup);
          const idx = guide.sections.indexOf(section);
          const next = guide.sections[idx + 1];
          const now = openMissables(section, lookup);
          const soon = next ? openMissables(next, lookup) : [];
          const later = guide.sections.slice(idx + 2).flatMap((s) => openMissables(s, lookup).map((item) => ({ item, section: s })));
          const label = entry.sectionLabel.toLowerCase().replace(/s$/, '');
          return (
            <div key={entry.slug} class="upnext-card">
              <div class="upnext-head">
                <Cover game={game} size={40} />
                <a class="upnext-game" href={`#/game/${entry.slug}/chapters/${section.id}`}>
                  {game.name}
                </a>
              </div>
              <label class="on-chapter-select">
                <span>I'm on {label}</span>
                <select value={section.id} onChange={(e) => setCurrentSection(entry.slug, e.currentTarget.value)}>
                  {guide.sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {sectionName(guide, s)}
                    </option>
                  ))}
                </select>
              </label>
              {now.length || soon.length ? (
                <ul class="upnext-list">
                  {now.map((item) => (
                    <li key={item.id}>
                      <a href={`#/game/${entry.slug}/chapters/${section.id}/${item.id}`}>{item.name}</a>
                      <span class="warn-text small"> · {item.missableNote ?? (item.choice ? `pick ${item.choice.pick}` : 'missable')}</span>
                    </li>
                  ))}
                  {soon.map((item) => (
                    <li key={item.id}>
                      <a href={`#/game/${entry.slug}/chapters/${next!.id}/${item.id}`}>{item.name}</a>
                      <span class="small"> · next: {sectionName(guide, next!)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <>
                  <p class="small done">No missables left in this {label} or the next one.</p>
                  {later[0] ? (
                    <p class="small">
                      Further on:{' '}
                      <a href={`#/game/${entry.slug}/chapters/${later[0].section.id}/${later[0].item.id}`}>{later[0].item.name}</a> (
                      {sectionName(guide, later[0].section)}){later.length > 1 ? ` and ${later.length - 1} more` : ''}.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          );
        })
      )}

      <h2 class="section-title">Close to the platinum</h2>
      {loading ? (
        <p class="section-note">Checking your games...</p>
      ) : close.length ? (
        close.map(({ game, missing }) => (
          <div key={game.slug} class="upnext-card">
            <div class="upnext-head">
              <Cover game={game} size={40} />
              <a class="upnext-game" href={`#/game/${game.slug}/trophies`}>
                {game.name}
              </a>
              <span class="hand accent nowrap">{missing.length} to go</span>
            </div>
            <ul class="upnext-list">
              {missing.map((t) => (
                <li key={t.id}>
                  <a href={`#/game/${game.slug}/trophies/${t.id}`}>{t.hidden && !showSpoilers ? 'Hidden trophy' : t.name}</a>
                  <span class={`small grade-tag ${t.grade}`}> · {t.grade}</span>
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p class="section-note">No game is 1 to 3 trophies from the platinum right now (DLC trophies are not counted).</p>
      )}

      {guided.length ? (
        <>
          <h2 class="section-title">Cleanup</h2>
          {guided.map((entry) => {
            const game = gamesBySlug.get(entry.slug)!;
            const guide = guides.get(entry.slug);
            if (!guide) return null;
            const lookup = lookupFor(game, guide);
            const left = guideProgress(guide, lookup);
            const collectiblesLeft = collectibleGroups(guide)
              .map((g) => ({ category: g.category, left: g.entries.filter((e) => !isDone(itemStatus(e.item, lookup))).length }))
              .filter((g) => g.left > 0);
            const nextStep = guide.roadmap.flatMap((s) => s.steps).find((s) => !isStepTicked(entry.slug, s.id));
            return (
              <div key={entry.slug} class="upnext-card">
                <div class="upnext-head">
                  <Cover game={game} size={40} />
                  <a class="upnext-game" href={`#/game/${entry.slug}/collectibles`}>
                    {game.name}
                  </a>
                  <span class="hand accent nowrap">{left.total - left.done} left</span>
                </div>
                {collectiblesLeft.length ? (
                  <p class="small">{collectiblesLeft.map((g) => `${g.category}: ${g.left}`).join(' · ')}</p>
                ) : (
                  <p class="small done">All collectibles done.</p>
                )}
                {nextStep ? (
                  <p class="small">
                    Next roadmap step: <a href={`#/game/${entry.slug}/roadmap`}>{nextStep.text}</a>
                  </p>
                ) : null}
              </div>
            );
          })}
        </>
      ) : null}
    </main>
  );
}
