import type { TitlesFile } from '../shared/psn-types.ts';
import { BackIcon, Cover } from '../components/ui.tsx';
import { hasData, total } from '../lib/games.ts';
import { guideFor } from '../lib/guides.ts';
import { manualTicksFor, useStore } from '../lib/store.ts';
import { pendingManualIds } from '../lib/trophies.ts';
import { TrophiesTab } from './TrophiesTab.tsx';

export type GameTab = 'roadmap' | 'chapters' | 'trophies' | 'collectibles';

const TABS: { id: GameTab; label: string }[] = [
  { id: 'roadmap', label: 'Roadmap' },
  { id: 'chapters', label: 'Chapters' },
  { id: 'trophies', label: 'Trophies' },
  { id: 'collectibles', label: 'Collect.' },
];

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

export function GamePage({ data, slug, tab }: { data: TitlesFile; slug: string; tab?: string }) {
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
  const current: GameTab = TABS.some((t) => t.id === tab) ? (tab as GameTab) : guide ? 'roadmap' : 'trophies';
  const pending = game.npCommunicationId
    ? pendingManualIds(manualTicksFor(game.npCommunicationId).keys(), game.earnedIds).length
    : 0;

  return (
    <main class="page has-tabbar">
      <header class="game-header">
        <a class="icon-button" href="#/" aria-label="Back to games">
          <BackIcon />
        </a>
        <Cover game={game} size={40} />
        <div class="game-header-text">
          <h1 class="game-title">{game.name}</h1>
          <p class="subtitle">
            {hasData(game) ? `${total(game.earned)} of ${total(game.defined)} trophies` : 'no trophy data'}
            {pending ? <span class="pending"> +{pending} not synced</span> : null}
          </p>
        </div>
      </header>

      <nav class="segmented" aria-label="Game sections">
        {TABS.map((t) => (
          <a
            key={t.id}
            href={`#/game/${slug}/${t.id}`}
            class={`segment${current === t.id ? ' active' : ''}`}
            aria-current={current === t.id ? 'page' : undefined}
          >
            {t.label}
          </a>
        ))}
      </nav>

      {current === 'trophies' ? (
        <TrophiesTab game={game} />
      ) : guide ? null : (
        <NoGuideYet name={game.name} slug={slug} />
      )}
    </main>
  );
}
