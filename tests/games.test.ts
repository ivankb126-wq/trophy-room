import { describe, expect, it } from 'vitest';
import type { TrackedGame } from '../src/shared/psn-types.ts';
import { formatEstimate, formatSyncTime, initials, isStale, sortClosestToPlatinum, sortQuickest, tokenDaysOld } from '../src/lib/games.ts';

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

describe('platinum estimates', () => {
  it('formats difficulty and hours', () => {
    expect(formatEstimate({ difficulty: 3, hoursMin: 20, hoursMax: 25, source: 'https://x' })).toBe('3/10 · 20 to 25 h');
    expect(formatEstimate({ difficulty: 4.5, hoursMin: 50, source: 'https://x' })).toBe('4.5/10 · about 50 h');
    expect(formatEstimate({ hoursMin: 15, hoursMax: 20, source: 'https://x' })).toBe('15 to 20 h');
    expect(formatEstimate(undefined)).toBe('');
  });
  it('sorts the quickest platinum first, unknown and finished games last', () => {
    const hours: Record<string, number> = { a: 40, b: 10, c: 25 };
    const list = [game('a', 10), game('b', 10), game('done', 50, true), game('c', 10), game('unknown', 10)];
    const sorted = sortQuickest(list, (g) => (hours[g.slug] ? { hoursMin: hours[g.slug], source: 'https://x' } : undefined));
    expect(sorted.map((g) => g.slug)).toEqual(['b', 'c', 'a', 'unknown', 'done']);
  });
});

describe('sync reminders', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  it('calls data stale after 36 hours', () => {
    expect(isStale('2026-12-09T12:00:00Z', now)).toBe(false);
    expect(isStale('2026-12-08T23:00:00Z', now)).toBe(true);
    expect(isStale(null, now)).toBe(false);
  });
  it('counts token age in days', () => {
    expect(tokenDaysOld('2026-10-20T12:00:00Z', now)).toBe(51);
    expect(tokenDaysOld(null, now)).toBe(null);
  });
});
