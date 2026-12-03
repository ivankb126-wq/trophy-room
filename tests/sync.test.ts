import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFixtureClient } from '../scripts/sync/fixture-client.ts';
import type { GamesConfig } from '../scripts/sync/match.ts';
import { runSync } from '../scripts/sync/sync.ts';

const config = JSON.parse(readFileSync('config/games.json', 'utf8')) as GamesConfig;

describe('runSync on fixture data', async () => {
  const result = await runSync(createFixtureClient('fixtures/psn'), config, new Date('2026-12-03T17:04:00Z'));
  const bySlug = new Map(result.titles.games.map((g) => [g.slug, g]));

  it('lists every tracked game, in config order', () => {
    expect(result.titles.games.map((g) => g.slug)).toEqual(config.games.map((g) => g.slug));
    expect(result.titles.syncedAt).toBe('2026-12-03T17:04:00.000Z');
    expect(result.titles.status.ok).toBe(true);
  });

  it('uses the PS5 Cyberpunk list and its cover art', () => {
    const cp = bySlug.get('cyberpunk-2077')!;
    expect(cp.npCommunicationId).toBe('NPWR90003_00');
    expect(cp.platform).toBe('PS5');
    expect(cp.lastPlayedAt).toBe('2026-12-01T20:00:00Z');
  });

  it('copies Sony counts', () => {
    const apt = bySlug.get('a-plague-tale-requiem')!;
    expect(apt.defined).toEqual({ platinum: 1, gold: 3, silver: 7, bronze: 25 });
    expect(apt.earned).toEqual({ platinum: 0, gold: 2, silver: 7, bronze: 25 });
  });

  it('writes one trophy file per found game, with earned flags and DLC groups', () => {
    const found = result.titles.games.filter((g) => g.npCommunicationId);
    expect(result.games).toHaveLength(found.length);
    const cp = result.games.find((g) => g.npCommunicationId === 'NPWR90003_00')!;
    expect(cp.groups.map((g) => g.id)).toEqual(['default', '001']);
    expect(cp.trophies.filter((t) => t.groupId === '001')).toHaveLength(6);
    const earned = cp.trophies.filter((t) => t.earned).length;
    const summary = bySlug.get('cyberpunk-2077')!.earned!;
    expect(earned).toBe(summary.platinum + summary.gold + summary.silver + summary.bronze);
    expect(cp.trophies.every((t) => t.earned === Boolean(t.earnedAt))).toBe(true);
  });

  it('marks games that are not on the account', () => {
    expect(bySlug.get('grand-theft-auto-vi')!.match).toBe('not-found');
    expect(bySlug.get('kena-bridge-of-spirits')!.match).toBe('ambiguous');
  });
});
