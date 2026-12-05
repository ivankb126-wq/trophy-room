import type { TitlesFile, TrackedGame } from '../shared/psn-types.ts';
import { BackIcon, Cover, PinIcon, PlatinumBadge } from '../components/ui.tsx';
import { useGameContext } from '../lib/game-context.ts';
import { hasData, hasPlatinum, total } from '../lib/games.ts';
import { guideFor } from '../lib/guides.ts';
import { backFromGame } from '../lib/nav.ts';
import { getLastTab, isPinned, manualTicksFor, setLastTab, setPinned, useStore } from '../lib/store.ts';
import { pendingManualIds } from '../lib/trophies.ts';
import { ChaptersTab, CollectiblesTab, RoadmapTab } from './GuideTabs.tsx';
import { TrophiesTab } from './TrophiesTab.tsx';

export type GameTab = 'roadmap' | 'chapters' | 'trophies' | 'collectibles';
const TAB_IDS: GameTab[] = ['roadmap', 'chapters', 'trophies', 'collectibles'];

function NoGuideYet({ name, slug }: { name: string; slug: string }) {
  return (
    <div class="empty-card">
      <p class="empty-title">No guide yet</p>
      <p>
        There is no guide for {name} yet. When there is one, this tab shows the roadmap, the chapters with every collectible in the
        order you find it, and the missable warnings.
      </p>
      <p>
        Until then, the <a href={`#/game/${slug}/trophies`}>Trophies</a> tab shows what you still need.
      </p>
    </div>
  );
}

function GuideTab({ game, tab, sub }: { game: TrackedGame; tab: GameTab; sub: string[] }) {
  const ctx = useGameContext(game);
  if (ctx.state === 'loading') return <p class="empty">Loading the guide...</p>;
  if (ctx.state === 'error') return <p class="empty">Could not load the guide ({ctx.message}). Check your connection and try again.</p>;
  if (tab === 'roadmap') return <RoadmapTab ctx={ctx.value} />;
  if (tab === 'collectibles') return <CollectiblesTab ctx={ctx.value} />;
  return <ChaptersTab ctx={ctx.value} sectionId={sub[0]} itemId={sub[1]} />;
}

export function GamePage({ data, slug, tab, sub = [] }: { data: TitlesFile; slug: string; tab?: string; sub?: string[] }) {
  useStore();
  const game = data.games.find((g) => g.slug === slug);
  if (!game) {
    return (
      <main class="page">
        <a class="icon-button" href="#/" aria-label="Back">
          <BackIcon />
        </a>
        <p class="empty">This game is not on the list.</p>
      </main>
    );
  }

  const guide = guideFor(slug);
  const remembered = getLastTab(slug) as GameTab | undefined;
  const current: GameTab = TAB_IDS.includes(tab as GameTab)
    ? (tab as GameTab)
    : remembered && TAB_IDS.includes(remembered) && (guide || remembered === 'trophies')
      ? remembered
      : guide
        ? 'roadmap'
        : 'trophies';
  const pending = game.npCommunicationId
    ? pendingManualIds(manualTicksFor(game.npCommunicationId).keys(), game.earnedIds).length
    : 0;
  const pinned = isPinned(slug);
  // Saved after this render, so opening the game next time starts on this tab.
  queueMicrotask(() => setLastTab(slug, current));
  const labels: Record<GameTab, string> = {
    roadmap: 'Roadmap',
    chapters: guide?.sectionLabel ?? 'Chapters',
    trophies: 'Trophies',
    collectibles: 'Collect.',
  };

  return (
    <main class="page has-tabbar">
      <header class="game-header">
        <a class="icon-button" href={backFromGame(slug)} aria-label="Back">
          <BackIcon />
        </a>
        <span class="cover-wrap">
          <Cover game={game} size={40} />
          {hasPlatinum(game) ? <PlatinumBadge size={20} label="Platinum earned" /> : null}
        </span>
        <div class="game-header-text">
          <h1 class="game-title">{game.name}</h1>
          <p class="subtitle">
            {hasPlatinum(game) ? <span class="plat-text">Platinum · </span> : null}
            {hasData(game) ? `${total(game.earned)} of ${total(game.defined)} trophies` : 'trophies not synced yet'}
            {pending ? <span class="pending"> +{pending} not synced</span> : null}
          </p>
        </div>
        <button
          type="button"
          class={`icon-button pin-button${pinned ? ' pinned' : ''}`}
          aria-pressed={pinned}
          aria-label={pinned ? 'Unpin: not playing this now' : 'Pin: playing this now'}
          onClick={() => setPinned(slug, !pinned)}
        >
          <PinIcon filled={pinned} />
        </button>
      </header>

      <nav class="segmented" aria-label="Game sections">
        {TAB_IDS.map((id) => (
          <a key={id} href={`#/game/${slug}/${id}`} class={`segment${current === id ? ' active' : ''}`} aria-current={current === id ? 'page' : undefined}>
            {labels[id]}
          </a>
        ))}
      </nav>

      {current === 'trophies' ? (
        <TrophiesTab game={game} openTrophyId={sub[0] ? Number(sub[0]) : undefined} />
      ) : guide ? (
        <GuideTab game={game} tab={current} sub={sub} />
      ) : (
        <NoGuideYet name={game.name} slug={slug} />
      )}
    </main>
  );
}
