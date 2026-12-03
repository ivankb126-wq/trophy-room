import { describe, expect, it } from 'vitest';
import type { TrackedGame } from '../src/shared/psn-types.ts';
import { formatSyncTime, initials, sortClosestToPlatinum } from '../src/lib/games.ts';

const counts = (platinum: number, bronze: number) => ({ platinum, gold: 0, silver: 0, bronze });

function game(slug: string, progress: number, platinum = false, found = true): TrackedGame {
  return found
    ? {
        slug,
        name: slug,
        match: 'name',
        npCommunicationId: `NPWR_${slug}`,
        defined: counts(1, 10),
        earned: counts(platinum ? 1 : 0, 5),
        progress,
      }
    : { slug, name: slug, match: 'not-found' };
}

describe('sortClosestToPlatinum', () => {
  it('puts games without the platinum first, by progress, then platinums, then missing games', () => {
    const sorted = sortClosestToPlatinum([
      game('missing', 0, false, false),
      game('done', 100, true),
      game('low', 20),
      game('high', 96),
    ]);
    expect(sorted.map((g) => g.slug)).toEqual(['high', 'low', 'done', 'missing']);
  });
});

describe('initials', () => {
  it('takes two letters', () => {
    expect(initials('A Plague Tale: Requiem')).toBe('AP');
    expect(initials('Vampyr')).toBe('VA');
    expect(initials('Kena: Bridge of Spirits')).toBe('KE');
    expect(initials('The Outer Worlds')).toBe('OW');
    expect(initials('Cyberpunk 2077')).toBe('CY');
  });
});

describe('formatSyncTime', () => {
  const now = new Date('2026-12-03T19:00:00Z');
  it('says today, yesterday, or the date', () => {
    expect(formatSyncTime('2026-12-03T17:04:00Z', now, 'Europe/Zagreb')).toBe('today, 18:04');
    expect(formatSyncTime('2026-12-02T05:10:00Z', now, 'Europe/Zagreb')).toBe('yesterday, 06:10');
    expect(formatSyncTime('2026-11-28T17:04:00Z', now, 'Europe/Zagreb')).toBe('28 Nov, 18:04');
  });
});
