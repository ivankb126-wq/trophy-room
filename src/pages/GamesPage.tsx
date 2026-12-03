import { useState } from 'preact/hooks';
import type { Grade, TitlesFile, TrackedGame } from '../shared/psn-types.ts';
import { Chip, Cover, Ring, SlidersIcon, SyncBanner } from '../components/ui.tsx';
import { formatDay, formatEstimate, formatSyncTime, hasData, hasPlatinum, sortGames, total, type GamesSort } from '../lib/games.ts';
import { guideFor } from '../lib/guides.ts';
import { getSetting, manualTicksFor, setSetting, useStore } from '../lib/store.ts';
import { pendingManualIds } from '../lib/trophies.ts';

const GRADES: { key: Grade; label: string }[] = [
  { key: 'platinum', label: 'Platinum' },
  { key: 'gold', label: 'Gold' },
  { key: 'silver', label: 'Silver' },
  { key: 'bronze', label: 'Bronze' },
];

const SORTS: { id: GamesSort; label: string }[] = [
  { id: 'closest', label: 'Closest to platinum' },
  { id: 'played', label: 'Last played' },
  { id: 'quickest', label: 'Quickest platinum' },
  { id: 'az', label: 'A to Z' },
];

/** Missable trophies from the guide that are not earned or ticked yet. */
function missablesLeft(game: TrackedGame): number {
  const ids = guideFor(game.slug)?.missableTrophyIds ?? [];
  if (!ids.length) return 0;
  const earned = new Set(game.earnedIds ?? []);
  const manual = game.npCommunicationId ? manualTicksFor(game.npCommunicationId) : new Map();
  return ids.filter((id) => !earned.has(id) && !manual.has(id)).length;
}

function GameCard({ game, synced }: { game: TrackedGame; synced: boolean }) {
  const guide = guideFor(game.slug);

  if (!hasData(game)) {
    return (
      <li>
        <div class="game-card">
          <Cover game={game} />
          <div class="game-body">
            <p class="game-name">{game.name}</p>
            {synced ? <p class="tag warn">not found on your trophy list</p> : <p class="tag">no trophy data yet</p>}
          </div>
        </div>
      </li>
    );
  }

  const pending = game.npCommunicationId
    ? pendingManualIds(manualTicksFor(game.npCommunicationId).keys(), game.earnedIds).length
    : 0;
  const earned = new Set(game.earnedIds ?? []);
  const onlineLeft = (guide?.onlineTrophyIds ?? []).filter((id) => !earned.has(id)).length;
  const missLeft = missablesLeft(game);
  const estimate = hasPlatinum(game) ? '' : formatEstimate(guide?.platinumEstimate);
  const played = game.lastPlayedAt ? `played ${formatDay(game.lastPlayedAt)}` : null;

  return (
    <li>
      <a class="game-card" href={`#/game/${game.slug}`}>
        <Cover game={game} />
        <div class="game-body">
          <p class="game-name">{game.name}</p>
          <p class="game-count">
            {total(game.earned)} of {total(game.defined)} trophies
            {pending ? <span class="pending"> +{pending} not synced</span> : null}
          </p>
          <p class="game-grades">
            {GRADES.filter((g) => (game.defined?.[g.key] ?? 0) > 0).map((g) => (
              <span class="grade" key={g.key}>
                <span class={`grade-dot ${g.key}`} role="img" aria-label={g.label} />
                {game.earned?.[g.key] ?? 0}/{game.defined?.[g.key] ?? 0}
              </span>
            ))}
          </p>
          {estimate || missLeft ? (
            <p class="tag">
              {estimate ? <span>{estimate}</span> : null}
              {estimate && missLeft ? ' · ' : null}
              {missLeft ? <span class="warn-text">{missLeft === 1 ? '1 missable left' : `${missLeft} missables left`}</span> : null}
            </p>
          ) : null}
          <p class="tag">
            {hasPlatinum(game) ? <span class="done">platinum earned · </span> : null}
            {guide ? <span class="done">guide ready</span> : <span>no guide yet</span>}
            {guide?.coopOnly ? <span class="online-tag"> · co-op game</span> : onlineLeft ? <span class="online-tag"> · {onlineLeft} online left</span> : null}
            {played ? ` · ${played}` : null}
          </p>
        </div>
        <Ring game={game} />
      </a>
    </li>
  );
}

export function GamesPage({ data }: { data: TitlesFile }) {
  useStore();
  const sort = getSetting('gamesSort');
  const [onlyGuides, setOnlyGuides] = useState(false);
  const [onlyMissables, setOnlyMissables] = useState(false);

  const pinnedSlugs = getSetting('pinnedGames');
  const pinnedGames = pinnedSlugs.map((s) => data.games.find((g) => g.slug === s)).filter((g): g is TrackedGame => Boolean(g));

  let games = sortGames(data.games, sort, (g) => guideFor(g.slug)?.platinumEstimate).filter((g) => !pinnedSlugs.includes(g.slug));
  if (onlyGuides) games = games.filter((g) => guideFor(g.slug));
  if (onlyMissables) games = games.filter((g) => missablesLeft(g) > 0);

  const withData = data.games.filter(hasData);
  const over90 = withData.filter((g) => !hasPlatinum(g) && (g.progress ?? 0) >= 90).length;
  const missing = data.games.length - withData.length;

  return (
    <main class="page has-tabbar">
      <header class="games-header">
        <div>
          <h1 class="app-title">Trophy Room</h1>
          <p class="subtitle">
            {data.profile.onlineId} · {data.syncedAt ? `synced ${formatSyncTime(data.syncedAt)}` : 'not synced yet'}
            {data.fixture ? ' · test data' : ''}
          </p>
        </div>
        <a class="icon-button" href="#/settings" aria-label="Settings">
          <SlidersIcon />
        </a>
      </header>

      <SyncBanner status={data.status} syncedAt={data.syncedAt} />

      <section class="summary" aria-label="Summary">
        <div>
          <p class="summary-label">Platinums so far</p>
          <p class="summary-number">{data.profile.earned?.platinum ?? '?'}</p>
        </div>
        <div class="summary-side">
          <p>{data.games.length} games on the list</p>
          <p>{over90} over 90%</p>
        </div>
      </section>

      <div class="chip-row" role="group" aria-label="Sort and filter">
        {SORTS.map((s) => (
          <Chip key={s.id} active={sort === s.id} onClick={() => setSetting('gamesSort', s.id)}>
            {s.label}
          </Chip>
        ))}
        <span class="chip-divider" aria-hidden="true" />
        <Chip active={onlyGuides} onClick={() => setOnlyGuides(!onlyGuides)}>
          Has guide
        </Chip>
        <Chip active={onlyMissables} onClick={() => setOnlyMissables(!onlyMissables)}>
          Missables left
        </Chip>
      </div>

      {missing > 0 && data.syncedAt && !onlyGuides && !onlyMissables ? (
        <p class="section-note">
          {missing} {missing === 1 ? 'game is' : 'games are'} not on your PSN trophy list yet, or the name did not match.
        </p>
      ) : null}

      {pinnedGames.length ? (
        <>
          <h2 class="section-title">Playing now</h2>
          <ul class="game-list">
            {pinnedGames.map((g) => (
              <GameCard game={g} key={g.slug} synced={Boolean(data.syncedAt)} />
            ))}
          </ul>
          <h2 class="section-title">All games</h2>
        </>
      ) : (
        <p class="section-note">Tip: open a game and tap the pin at the top right to keep it here while you play it.</p>
      )}

      {games.length === 0 ? (
        <p class="empty">
          {onlyMissables
            ? 'No game has missable trophies left. Nice!'
            : pinnedGames.length
              ? 'Every game here is pinned above.'
              : 'No game matches these filters.'}
        </p>
      ) : (
        <ul class="game-list">
          {games.map((g) => (
            <GameCard game={g} key={g.slug} synced={Boolean(data.syncedAt)} />
          ))}
        </ul>
      )}
    </main>
  );
}
