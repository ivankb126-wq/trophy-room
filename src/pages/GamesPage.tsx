import { useState } from 'preact/hooks';
import type { Grade, SyncStatus, TitlesFile, TrackedGame } from '../shared/psn-types.ts';
import { SYNC_WORKFLOW_URL } from '../config.ts';
import {
  formatDay,
  formatSyncTime,
  hasData,
  hasPlatinum,
  initials,
  sortClosestToPlatinum,
  total,
} from '../lib/games.ts';

const GRADES: { key: Grade; label: string }[] = [
  { key: 'platinum', label: 'Platinum' },
  { key: 'gold', label: 'Gold' },
  { key: 'silver', label: 'Silver' },
  { key: 'bronze', label: 'Bronze' },
];

function WarningIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M12 3 2 20h20L12 3Z" stroke-linejoin="round" />
      <path d="M12 10v4M12 17v.5" stroke-linecap="round" />
    </svg>
  );
}

function SyncBanner({ status, syncedAt }: { status: SyncStatus; syncedAt: string | null }) {
  if (status.ok) return null;
  const since = syncedAt ? `Showing trophies from ${formatSyncTime(syncedAt)}.` : 'No trophies synced yet.';
  if (status.error === 'missing-token' || status.error === 'token-expired') {
    const title = status.error === 'missing-token' ? 'Trophy sync is not set up yet' : 'Trophy sync stopped';
    return (
      <div class="banner" role="alert">
        <WarningIcon />
        <div>
          <p class="banner-title">{title}</p>
          <p>
            {since} <a href="#/renew-token">{status.error === 'missing-token' ? 'Add your PSN token' : 'Renew your PSN token'}</a>
          </p>
        </div>
      </div>
    );
  }
  return (
    <div class="banner" role="alert">
      <WarningIcon />
      <div>
        <p class="banner-title">The last trophy sync failed</p>
        <p>
          {since} It will try again at the next sync. <a href={SYNC_WORKFLOW_URL}>See what happened</a>
        </p>
      </div>
    </div>
  );
}

function Cover({ game }: { game: TrackedGame }) {
  const [failed, setFailed] = useState(false);
  const src = game.coverUrl ?? game.iconUrl;
  return (
    <div class="cover" aria-hidden="true">
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        initials(game.name)
      )}
    </div>
  );
}

function Ring({ game }: { game: TrackedGame }) {
  const p = Math.max(0, Math.min(100, Math.round(game.progress ?? 0)));
  return (
    <div class={`ring${hasPlatinum(game) ? ' platinum' : ''}`} style={{ '--p': p }} aria-label={`${p} percent`}>
      <span>{p}%</span>
    </div>
  );
}

function GameCard({ game, synced }: { game: TrackedGame; synced: boolean }) {
  if (!hasData(game)) {
    return (
      <li class="game-card">
        <Cover game={game} />
        <div class="game-body">
          <p class="game-name">{game.name}</p>
          {synced ? <p class="tag warn">not found on your trophy list</p> : <p class="tag">no trophy data yet</p>}
        </div>
      </li>
    );
  }

  const earned = total(game.earned);
  const defined = total(game.defined);
  return (
    <li class="game-card">
      <Cover game={game} />
      <div class="game-body">
        <p class="game-name">{game.name}</p>
        <p class="game-count">
          {earned} of {defined} trophies
        </p>
        <p class="game-grades">
          {GRADES.filter((g) => (game.defined?.[g.key] ?? 0) > 0).map((g) => (
            <span class="grade" key={g.key} title={g.label}>
              <span class={`grade-dot ${g.key}`} aria-label={g.label} />
              {game.earned?.[g.key] ?? 0}/{game.defined?.[g.key] ?? 0}
            </span>
          ))}
        </p>
        <p class="tag">
          {hasPlatinum(game) ? <span class="done">platinum earned</span> : null}
          {hasPlatinum(game) && game.lastPlayedAt ? ' · ' : null}
          {game.lastPlayedAt ? `played ${formatDay(game.lastPlayedAt)}` : game.lastTrophyAt ? `last trophy ${formatDay(game.lastTrophyAt)}` : null}
          {game.platform ? ` · ${game.platform}` : null}
        </p>
      </div>
      <Ring game={game} />
    </li>
  );
}

export function GamesPage({ data }: { data: TitlesFile }) {
  const games = sortClosestToPlatinum(data.games);
  const withData = games.filter(hasData);
  const over90 = withData.filter((g) => !hasPlatinum(g) && (g.progress ?? 0) >= 90).length;
  const missing = games.length - withData.length;

  return (
    <main class="page">
      <h1 class="app-title">Trophy Room</h1>
      <p class="subtitle">
        {data.profile.onlineId} · {data.syncedAt ? `synced ${formatSyncTime(data.syncedAt)}` : 'not synced yet'}
        {data.fixture ? ' · test data' : ''}
      </p>

      <SyncBanner status={data.status} syncedAt={data.syncedAt} />

      <section class="summary" aria-label="Summary">
        <div>
          <p class="summary-label">Platinums so far</p>
          <p class="summary-number">{data.profile.earned?.platinum ?? '?'}</p>
        </div>
        <div class="summary-side">
          <p>{games.length} games on the list</p>
          <p>{over90} over 90%</p>
        </div>
      </section>

      <h2 class="section-title">Closest to platinum</h2>
      {missing > 0 && data.syncedAt ? (
        <p class="section-note">
          {missing} {missing === 1 ? 'game is' : 'games are'} not on your PSN trophy list yet, or the name did not match. They are at the
          bottom.
        </p>
      ) : null}
      <ul class="game-list">
        {games.map((g) => (
          <GameCard game={g} key={g.slug} synced={Boolean(data.syncedAt)} />
        ))}
      </ul>

      <footer class="footer">
        <p>Trophies sync by themselves at about 06:00 and 18:00.</p>
        <p>
          <a class="button-outline" href={SYNC_WORKFLOW_URL}>
            Sync now
          </a>
        </p>
        <p>Opens GitHub. Tap "Run workflow" there, then come back in about 3 minutes.</p>
      </footer>
    </main>
  );
}
