// Pure trophy logic: synced vs manual status, filters and counts. No storage access here.

import type { Grade, GradeCounts, TrophyInfo, TrackedGame } from '../shared/psn-types.ts';

export type TrophyState =
  /** Sony says it is earned. Always wins. */
  | 'synced'
  /** Ticked by hand, not confirmed by a sync yet. */
  | 'manual'
  | 'missing';

export function trophyState(t: Pick<TrophyInfo, 'earned'>, manual: boolean): TrophyState {
  if (t.earned) return 'synced';
  return manual ? 'manual' : 'missing';
}

export type TrophyFilter = 'missing' | 'earned' | 'missable' | 'online' | 'dlc' | 'all';

/**
 * Missing: everything Sony has not confirmed (manual ticks stay visible, struck through).
 * Earned: synced plus manual ticks. DLC: trophies outside the base game group.
 */
export function filterTrophies(
  trophies: TrophyInfo[],
  filter: TrophyFilter,
  manualIds: Set<number>,
  missableIds: Set<number> = new Set(),
  onlineIds: Set<number> = new Set(),
): TrophyInfo[] {
  switch (filter) {
    case 'missing':
      return trophies.filter((t) => !t.earned);
    case 'earned':
      return trophies.filter((t) => t.earned || manualIds.has(t.id));
    case 'missable':
      return trophies.filter((t) => missableIds.has(t.id));
    case 'online':
      return trophies.filter((t) => onlineIds.has(t.id));
    case 'dlc':
      return trophies.filter((t) => t.groupId !== 'default');
    default:
      return trophies;
  }
}

/** Manual ticks on trophies that Sony has not confirmed yet. */
export function pendingManualIds(manualIds: Iterable<number>, earnedIds: Iterable<number> | undefined): number[] {
  const earned = new Set(earnedIds ?? []);
  return [...manualIds].filter((id) => !earned.has(id));
}

export const GRADE_ORDER: Grade[] = ['platinum', 'gold', 'silver', 'bronze'];

export function countGrades(trophies: TrophyInfo[], include: (t: TrophyInfo) => boolean): GradeCounts {
  const c: GradeCounts = { platinum: 0, gold: 0, silver: 0, bronze: 0 };
  for (const t of trophies) if (include(t)) c[t.grade]++;
  return c;
}

/** Earned count including manual ticks, for the game page header. */
export function earnedWithManual(game: TrackedGame, manualIds: Iterable<number>): { synced: number; manual: number } {
  const e = game.earned;
  const synced = e ? e.platinum + e.gold + e.silver + e.bronze : 0;
  return { synced, manual: pendingManualIds(manualIds, game.earnedIds).length };
}

/** "12.3%" or "0.4%" for rarity. */
export function formatRarity(rarity: number | undefined): string | null {
  if (rarity === undefined) return null;
  return `${rarity < 10 ? rarity.toFixed(1) : Math.round(rarity)}%`;
}
