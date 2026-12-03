// Everything one game's guide screens need: the guide, the synced trophies and a lookup
// that combines them with Ivan's ticks.

import type { Guide, GuideItem } from '../shared/guide-types.ts';
import type { GameTrophiesFile, TrackedGame, TrophyInfo } from '../shared/psn-types.ts';
import { loadGameTrophies } from './data.ts';
import { trophiesCompletedBy, type Lookup } from './guide-progress.ts';
import { guideFor, loadGuide, useLoaded, type Loaded } from './guides.ts';
import { isItemTicked, manualTicksFor, setItemTicked, setManualTick, useStore } from './store.ts';
import { trophyState } from './trophies.ts';

export interface GameContext {
  game: TrackedGame;
  slug: string;
  guide: Guide;
  trophies: GameTrophiesFile | null;
  trophyById: Map<number, TrophyInfo>;
  lookup: Lookup;
}

export function makeLookup(slug: string, gameId: string | undefined, trophyById: Map<number, TrophyInfo>): Lookup {
  const manual = gameId ? manualTicksFor(gameId) : new Map();
  return {
    itemTicked: (id) => isItemTicked(slug, id),
    trophy: (id) => {
      const t = trophyById.get(id);
      return t ? trophyState(t, manual.has(id)) : manual.has(id) ? 'manual' : 'missing';
    },
  };
}

/** Loads the guide and trophy list for a game. The lookup is rebuilt on every render (ticks change). */
export function useGameContext(game: TrackedGame): Loaded<GameContext> {
  useStore();
  const guide = useLoaded(guideFor(game.slug) ? game.slug : undefined, loadGuide);
  const trophies = useLoaded(game.npCommunicationId, loadGameTrophies);
  if (guide.state !== 'ready') return guide;
  // Trophy data is optional for guide screens: they still work offline without it.
  const file = trophies.state === 'ready' ? trophies.value : null;
  const trophyById = new Map((file?.trophies ?? []).map((t) => [t.id, t]));
  return {
    state: 'ready',
    value: {
      game,
      slug: game.slug,
      guide: guide.value,
      trophies: file,
      trophyById,
      lookup: makeLookup(game.slug, game.npCommunicationId, trophyById),
    },
  };
}

/**
 * Ticks or unticks a guide item. A trophy step also ticks its trophies by hand
 * (until the sync confirms them). Returns trophies that ticking just completed.
 */
export function toggleItem(ctx: GameContext, item: GuideItem, next: boolean): number[] {
  setItemTicked(ctx.slug, item.id, next);
  const gameId = ctx.game.npCommunicationId;
  if (item.kind === 'trophy' && gameId) {
    for (const id of item.trophyIds ?? []) {
      const t = ctx.trophyById.get(id);
      if (t && !t.earned) setManualTick(gameId, id, t.grade, next);
    }
  }
  if (!next || item.kind !== 'collectible') return [];
  const fresh = makeLookup(ctx.slug, gameId, ctx.trophyById);
  return trophiesCompletedBy(ctx.guide, item.id, fresh);
}
