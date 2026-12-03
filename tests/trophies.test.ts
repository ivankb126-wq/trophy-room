import { describe, expect, it } from 'vitest';
import type { TrackedGame, TrophyInfo } from '../src/shared/psn-types.ts';
import { countGrades, earnedWithManual, filterTrophies, formatRarity, pendingManualIds, trophyState } from '../src/lib/trophies.ts';

function trophy(id: number, earned: boolean, extra: Partial<TrophyInfo> = {}): TrophyInfo {
  return { id, groupId: 'default', name: `T${id}`, detail: '', grade: 'bronze', hidden: false, earned, ...extra };
}

const list = [
  trophy(0, true, { grade: 'platinum' }),
  trophy(1, false),
  trophy(2, false, { hidden: true }),
  trophy(3, true),
  trophy(4, false, { groupId: '001' }),
];

describe('manual vs synced trophies', () => {
  it('a synced "earned" always wins over a manual tick', () => {
    expect(trophyState(list[0]!, false)).toBe('synced');
    expect(trophyState(list[0]!, true)).toBe('synced');
    expect(trophyState(list[1]!, true)).toBe('manual');
    expect(trophyState(list[1]!, false)).toBe('missing');
  });

  it('a manual tick counts as pending only until the sync confirms it', () => {
    expect(pendingManualIds([1, 3], [0, 3])).toEqual([1]);
    expect(pendingManualIds([1], undefined)).toEqual([1]);
  });

  it('the header count adds pending manual ticks', () => {
    const game: TrackedGame = {
      slug: 'g',
      name: 'G',
      match: 'pinned',
      earned: { platinum: 1, gold: 0, silver: 0, bronze: 1 },
      earnedIds: [0, 3],
    };
    expect(earnedWithManual(game, [1, 3])).toEqual({ synced: 2, manual: 1 });
  });
});

describe('filterTrophies', () => {
  const manual = new Set([1]);
  it('missing keeps manual ticks visible (struck through) until synced', () => {
    expect(filterTrophies(list, 'missing', manual).map((t) => t.id)).toEqual([1, 2, 4]);
  });
  it('earned includes synced and manual', () => {
    expect(filterTrophies(list, 'earned', manual).map((t) => t.id)).toEqual([0, 1, 3]);
  });
  it('dlc and missable', () => {
    expect(filterTrophies(list, 'dlc', manual).map((t) => t.id)).toEqual([4]);
    expect(filterTrophies(list, 'missable', manual, new Set([2])).map((t) => t.id)).toEqual([2]);
    expect(filterTrophies(list, 'all', manual)).toHaveLength(5);
  });
  it('online shows only trophies the guide marks as online', () => {
    expect(filterTrophies(list, 'online', manual, new Set(), new Set([3, 4])).map((t) => t.id)).toEqual([3, 4]);
    expect(filterTrophies(list, 'online', manual)).toEqual([]);
  });
});

describe('progress counting', () => {
  it('counts earned trophies per grade', () => {
    expect(countGrades(list, (t) => t.earned)).toEqual({ platinum: 1, gold: 0, silver: 0, bronze: 1 });
    expect(countGrades(list, () => true)).toEqual({ platinum: 1, gold: 0, silver: 0, bronze: 4 });
  });
  it('formats rarity', () => {
    expect(formatRarity(0.42)).toBe('0.4%');
    expect(formatRarity(56.7)).toBe('57%');
    expect(formatRarity(undefined)).toBeNull();
  });
});
