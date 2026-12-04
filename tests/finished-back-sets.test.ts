import { beforeEach, describe, expect, it } from 'vitest';
import type { GuideItem } from '../src/shared/guide-types.ts';
import type { TrackedGame } from '../src/shared/psn-types.ts';
import { isFinishedGame } from '../src/lib/games.ts';
import { itemStatus, provesWholeSet, type Lookup } from '../src/lib/guide-progress.ts';
import { backFromGame, backFromPage, noteScreen, resetTrail } from '../src/lib/nav.ts';

const counts = (platinum: number, gold: number) => ({ platinum, gold, silver: 0, bronze: 0 });
const game = (defined: ReturnType<typeof counts>, earned: ReturnType<typeof counts>): TrackedGame => ({
  slug: 'g',
  name: 'G',
  match: 'name',
  npCommunicationId: 'NPWR1',
  defined,
  earned,
});

describe('finished games', () => {
  it('a game is finished once the platinum is earned', () => {
    expect(isFinishedGame(game(counts(1, 10), counts(1, 10)))).toBe(true);
    expect(isFinishedGame(game(counts(1, 10), counts(0, 10)))).toBe(false);
  });

  it('a game without a platinum is finished at 100%', () => {
    expect(isFinishedGame(game(counts(0, 12), counts(0, 12)))).toBe(true);
    expect(isFinishedGame(game(counts(0, 12), counts(0, 11)))).toBe(false);
  });

  it('a game that has not synced yet is never finished', () => {
    expect(isFinishedGame({ slug: 'n', name: 'N', match: 'name' } as TrackedGame)).toBe(false);
  });
});

describe('back button', () => {
  beforeEach(resetTrail);

  it('goes back to Up Next, skipping the game\'s own tabs and items', () => {
    for (const h of ['#/', '#/up-next', '#/game/mafia', '#/game/mafia/chapters/ch-2', '#/game/mafia/chapters/ch-2/fox-3']) noteScreen(h);
    expect(backFromGame('mafia')).toBe('#/up-next');
  });

  it('falls back to the games list when the app opened on the game', () => {
    noteScreen('#/game/mafia/trophies');
    expect(backFromGame('mafia')).toBe('#/');
  });

  it('Settings goes back to where it was opened from', () => {
    for (const h of ['#/', '#/search', '#/settings']) noteScreen(h);
    expect(backFromPage('settings')).toBe('#/search');
  });
});

describe('collectibles done by a synced trophy', () => {
  const t = (name: string, detail: string) => ({ name, detail });

  it('only "all / every / each" trophies prove the whole set', () => {
    expect(provesWholeSet(t('Rustic Charm', 'Find all the Charms'))).toBe(true);
    expect(provesWholeSet(t('Say Cheese!', 'Took a photo of each crew member'))).toBe(true);
    expect(provesWholeSet(t('Strange Reality', 'Solve five Nursery Rhyme puzzles'))).toBe(false);
    expect(provesWholeSet(t('Double Feature', '[Tape 1] Completed 20% of all Collectible Memoirs.'))).toBe(false);
  });

  it('a collectible linked to a synced set trophy counts as done', () => {
    const item: GuideItem = { id: 'charm-1', kind: 'collectible', category: 'Charm', name: 'Charm 1', trophyIds: [63] } as GuideItem;
    const base: Lookup = { itemTicked: () => false, trophy: () => 'missing' };
    expect(itemStatus(item, base)).toBe('open');
    expect(itemStatus(item, { ...base, trophy: () => 'synced', provesSet: () => true })).toBe('synced');
    expect(itemStatus(item, { ...base, trophy: () => 'synced', provesSet: () => false })).toBe('open');
  });
});
