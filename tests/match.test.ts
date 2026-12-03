import { describe, expect, it } from 'vitest';
import type { TrophyTitle } from 'psn-api';
import { normalizeName, resolveGame } from '../scripts/sync/match.ts';

function title(id: string, name: string, platform: string, earned = 0): TrophyTitle {
  const zero = { platinum: 0 as const, gold: 0, silver: 0, bronze: 0 };
  return {
    npServiceName: platform === 'PS5' ? 'trophy2' : 'trophy',
    npCommunicationId: id,
    trophySetVersion: '01.00',
    trophyTitleName: name,
    trophyTitleIconUrl: '',
    trophyTitlePlatform: platform,
    hasTrophyGroups: false,
    definedTrophies: { ...zero, bronze: 10 },
    progress: 0,
    earnedTrophies: { ...zero, bronze: earned },
    hiddenFlag: false,
    lastUpdatedDateTime: '2026-01-01T00:00:00Z',
  };
}

describe('normalizeName', () => {
  it('ignores symbols, case, underscores and roman numerals', () => {
    expect(normalizeName('Watch_Dogs®')).toBe('watch dogs');
    expect(normalizeName('Alan Wake II')).toBe(normalizeName('Alan Wake 2'));
    expect(normalizeName('Mass Effect™: Andromeda')).toBe('mass effect andromeda');
    expect(normalizeName("Assassin's Creed® III")).toBe('assassins creed 3');
    expect(normalizeName('Lost Records: Bloom & Rage')).toBe('lost records bloom and rage');
  });
});

describe('resolveGame', () => {
  const titles = [
    title('NPWR1', 'Cyberpunk 2077', 'PS4', 20),
    title('NPWR2', 'Cyberpunk 2077', 'PS5', 5),
    title('NPWR3', 'Life is Strange', 'PS4'),
    title('NPWR4', 'Life is Strange: Before the Storm', 'PS4'),
    title('NPWR5', 'Kena: Bridge of Spirits', 'PS4', 1),
    title('NPWR6', 'Kena: Bridge of Spirits', 'PS5', 9),
  ];

  it('uses the platform to pick the PS5 list', () => {
    const r = resolveGame({ slug: 'cp', name: 'Cyberpunk 2077', platform: 'PS5' }, titles);
    expect(r.match).toBe('name');
    expect(r.title?.npCommunicationId).toBe('NPWR2');
  });

  it('a pinned id always wins over the name', () => {
    const r = resolveGame({ slug: 'cp', name: 'Something else', npCommunicationId: 'NPWR1' }, titles);
    expect(r.match).toBe('pinned');
    expect(r.title?.npCommunicationId).toBe('NPWR1');
  });

  it('never matches a different game in the same series', () => {
    const r = resolveGame({ slug: 'lis', name: 'Life is Strange' }, titles);
    expect(r.title?.npCommunicationId).toBe('NPWR3');
    const missing = resolveGame({ slug: 'lisde', name: 'Life is Strange: Double Exposure' }, titles);
    expect(missing.match).toBe('not-found');
    expect(missing.title).toBeUndefined();
    expect(missing.candidates?.map((c) => c.npCommunicationId)).toContain('NPWR3');
  });

  it('flags two lists with the same name and picks the most played one', () => {
    const r = resolveGame({ slug: 'kena', name: 'Kena: Bridge of Spirits' }, titles);
    expect(r.match).toBe('ambiguous');
    expect(r.title?.npCommunicationId).toBe('NPWR6');
  });

  it('reports a pinned id that is not on the account as not found', () => {
    expect(resolveGame({ slug: 'x', name: 'X', npCommunicationId: 'NPWR999' }, titles).match).toBe('not-found');
  });
});
