import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { indexEntry, validateGuide } from '../scripts/guides/validate.ts';
import type { Guide, GuideItem, GuideSection } from '../src/shared/guide-types.ts';
import {
  collectibleGroups,
  firstUnfinishedSection,
  formatTimestamp,
  guideProgress,
  itemBlocks,
  itemStatus,
  itemsForTrophy,
  itemsNeeded,
  openMissables,
  runOf,
  sectionName,
  sectionProgress,
  sectionsInRun,
  trophiesCompletedBy,
  videoLink,
  whereText,
  type Lookup,
} from '../src/lib/guide-progress.ts';
import type { TrophyState } from '../src/lib/trophies.ts';
import { findGames, matches, matchesInGame, searchable } from '../src/lib/search.ts';

const demo = JSON.parse(readFileSync('fixtures/guides/mafia-the-old-country/guide.json', 'utf8')) as Guide;
const clone = (): Guide => JSON.parse(JSON.stringify(demo)) as Guide;
const trophyIds = new Set(Array.from({ length: 63 }, (_, i) => i));
const ctx = { slug: 'mafia-the-old-country', pinnedId: 'NPWR90008_00', trophyIds };

function lookup(ticked: string[], trophies: Record<number, TrophyState> = {}): Lookup {
  const set = new Set(ticked);
  return { itemTicked: (id) => set.has(id), trophy: (id) => trophies[id] ?? 'missing' };
}

describe('guide validation', () => {
  it('accepts the demo guide', () => {
    expect(validateGuide(demo, ctx).errors).toEqual([]);
  });

  it('reports schema problems', () => {
    const g = clone() as unknown as Record<string, unknown>;
    delete g.sections;
    expect(validateGuide(g, ctx).errors.join()).toContain('sections');
    const bad = clone();
    bad.sections[0]!.items[0]!.id = 'Has Spaces';
    expect(validateGuide(bad, ctx).errors.join()).toContain('pattern');
  });

  it('rejects duplicate ids, because ticks are saved by id', () => {
    const g = clone();
    g.sections[1]!.items[0]!.id = 'p-card-1';
    expect(validateGuide(g, ctx).errors.join()).toContain('"p-card-1" is used twice');
  });

  it('rejects trophy ids that are not in the synced list, and tips linking to missing items', () => {
    const g = clone();
    g.sections[0]!.items[0]!.trophyIds = [999];
    g.trophyTips![0]!.itemIds = ['nope'];
    const errors = validateGuide(g, ctx).errors.join('\n');
    expect(errors).toContain('trophy id 999');
    expect(errors).toContain('"nope"');
  });

  it('rejects a guide for the wrong trophy list or an unknown game', () => {
    expect(validateGuide(demo, { ...ctx, pinnedId: 'NPWR00001_00' }).errors.join()).toContain('does not match');
    expect(validateGuide(demo, { ...ctx, pinnedId: undefined }).errors.join()).toContain('not a game');
    const unpinned: Partial<Guide> = { ...demo };
    delete unpinned.npCommunicationId;
    const early = validateGuide(unpinned, { ...ctx, pinnedId: '' });
    expect(early.errors).toEqual([]);
    expect(early.warnings.join()).toContain('not pinned');
    expect(validateGuide(unpinned, ctx).errors.join()).toContain('is missing');
  });

  it('builds the index entry', () => {
    const e = indexEntry('mafia-the-old-country', demo);
    expect(e.missableItemCount).toBe(2);
    expect(e.missableTrophyIds).toEqual([31, 32]);
    expect(e.itemCount).toBe(7);
    expect(e.onlineTrophyIds).toEqual([]);
    expect(e.coopOnly).toBe(false);
    const online = indexEntry('x', { ...demo, onlineTrophyIds: [9, 3], coopOnly: true });
    expect(online.onlineTrophyIds).toEqual([3, 9]);
    expect(online.coopOnly).toBe(true);
  });

  it('rejects an online trophy id that is not in the trophy list', () => {
    expect(validateGuide({ ...demo, onlineTrophyIds: [9999] }, ctx).errors.join()).toContain('onlineTrophyIds');
  });
});

describe('runs and choice maps', () => {
  const withRuns = (): Guide => {
    const g = clone();
    g.runs = [
      { id: 'r1', title: 'Run 1: Best ending', short: 'Run 1', goal: 'Everyone lives.' },
      { id: 'r2', title: 'Run 2: Opposite choices', short: 'Run 2', goal: 'The other destinies.' },
    ];
    g.sections.forEach((s, i) => (s.run = i < 2 ? 'r1' : 'r2'));
    const step = g.sections[0]!.items[0]!;
    g.choiceMap = {
      chains: [{ id: 'chain-a', title: 'A chain', run: 'r1', result: 'A trophy', wrong: 'Locked out', steps: [{ when: 'Chapter 1', text: 'Pick A', role: 'must', itemId: step.id }] }],
    };
    return g;
  };

  it('accepts runs, choices and a choice map that link up', () => {
    const g = withRuns();
    const s = g.sections[0]!.items.find((i) => i.kind === 'step') ?? g.sections[0]!.items[0]!;
    s.kind = 'step';
    s.choice = { pick: 'Joke', effect: 'Loyal goes up', why: 'Hero destiny later', flags: ['critical-dialogue', 'ending'], certainty: 'confirmed' };
    expect(validateGuide(g, ctx).errors).toEqual([]);
  });

  it('rejects a section without a run, a run out of order, and broken chain links', () => {
    const g = withRuns();
    delete g.sections[0]!.run;
    g.sections[1]!.run = 'r2';
    g.sections[2]!.run = 'r1';
    g.choiceMap!.chains[0]!.steps[0]!.itemId = 'nope';
    g.choiceMap!.chains[0]!.run = 'r9';
    const errors = validateGuide(g, ctx).errors.join('\n');
    expect(errors).toContain('needs "run"');
    expect(errors).toContain('keep each run');
    expect(errors).toContain('links to item "nope"');
    expect(errors).toContain('run "r9"');
  });

  it('rejects an unknown warning label', () => {
    const g = clone();
    g.sections[0]!.items[0]!.choice = { pick: 'A', flags: ['scary' as never] };
    expect(validateGuide(g, ctx).errors.join()).toContain('schema');
  });

  it('names and groups sections by run', () => {
    const g = withRuns();
    const last = g.sections[g.sections.length - 1]!;
    expect(runOf(g, last)?.short).toBe('Run 2');
    expect(sectionName(g, last)).toBe(`Run 2 · ${last.title}`);
    expect(sectionsInRun(g, 'r1').map((s) => s.id)).toEqual(g.sections.slice(0, 2).map((s) => s.id));
    expect(sectionName(demo, demo.sections[0]!)).toBe(demo.sections[0]!.title);
    expect(sectionsInRun(demo, undefined)).toHaveLength(demo.sections.length);
  });
});

describe('guide progress', () => {
  it('a trophy step counts as done when Sony confirms the trophy', () => {
    const step = demo.sections[0]!.items[0]!;
    expect(itemStatus(step, lookup([]))).toBe('open');
    expect(itemStatus(step, lookup([], { 17: 'synced' }))).toBe('synced');
    expect(itemStatus(step, lookup([], { 17: 'manual' }))).toBe('manual-trophy');
    expect(itemStatus(step, lookup(['p-story']))).toBe('ticked');
  });

  it('counts chapters and the whole guide', () => {
    const l = lookup(['p-card-1'], { 17: 'synced' });
    expect(sectionProgress(demo.sections[0]!, l)).toEqual({ done: 2, total: 2 });
    expect(guideProgress(demo, l)).toEqual({ done: 2, total: 7 });
    expect(firstUnfinishedSection(demo, l).id).toBe('chapter-1');
  });

  it('starts on the first story section, not an unfinished any-time one', () => {
    const g = clone();
    g.sections[0]!.anyTime = true;
    expect(firstUnfinishedSection(g, lookup([])).id).toBe(g.sections[1]!.id);
  });

  it('tick ids survive guide updates (reordered, renamed, new and removed items)', () => {
    const ticks = ['p-card-1', 'c1-card-2', 'c2-poem', 'removed-item'];
    const updated = clone();
    // New version: chapter 1 items reordered and renamed, a new item added, one item moved to chapter 2.
    const c1 = updated.sections[1]!;
    c1.items.reverse();
    c1.items.find((i) => i.id === 'c1-card-2')!.name = 'Demo card: Fountain (renamed)';
    c1.items.push({ id: 'c1-new', kind: 'optional', name: 'New item' });
    const moved = c1.items.splice(c1.items.findIndex((i) => i.id === 'c1-letter'), 1)[0]!;
    updated.sections[2]!.items.unshift(moved);

    const l = lookup(ticks);
    const before = guideProgress(demo, l);
    const after = guideProgress(updated, l);
    expect(before).toEqual({ done: 3, total: 7 });
    expect(after).toEqual({ done: 3, total: 8 });
    expect(itemStatus(updated.sections[1]!.items.find((i) => i.id === 'c1-card-2')!, l)).toBe('ticked');
  });

  it('a walkthrough step is done when its trophy syncs, but never counts as the trophy itself', () => {
    const step = { id: 's', kind: 'step' as const, name: 'Left gate', trophyIds: [19] };
    expect(itemStatus(step, lookup([], { 19: 'synced' }))).toBe('synced');
    expect(itemStatus(step, lookup([], { 19: 'manual' }))).toBe('open');
    expect(itemStatus(step, lookup(['s']))).toBe('ticked');
  });

  it('splits a chapter into blocks at each heading', () => {
    const blocks = itemBlocks({
      id: 'c',
      title: 'C',
      items: [
        { id: 'a', kind: 'optional', name: 'A' },
        { id: 'b', kind: 'step', name: 'B', heading: 'Sneak in', headingNote: 'Reload if seen.' },
        { id: 'c', kind: 'trophy', name: 'C' },
      ],
    });
    expect(blocks.map((b) => [b.heading, b.note, b.items.map((i) => i.id)])).toEqual([
      [undefined, undefined, ['a']],
      ['Sneak in', 'Reload if seen.', ['b', 'c']],
    ]);
  });

  it('groups collectibles by type in the order you meet them', () => {
    const groups = collectibleGroups(demo);
    expect(groups.map((g) => [g.category, g.entries.length])).toEqual([
      ['Demo card', 3],
      ['Demo letter', 1],
    ]);
  });

  it('offers the trophy after the last collectible of a set', () => {
    expect(itemsForTrophy(demo, 30).map((l) => l.item.id)).toEqual(['p-card-1', 'c1-card-2', 'c2-card-3']);
    expect(trophiesCompletedBy(demo, 'c2-card-3', lookup(['p-card-1', 'c1-card-2', 'c2-card-3']))).toEqual([30]);
    expect(trophiesCompletedBy(demo, 'c1-card-2', lookup(['p-card-1', 'c1-card-2']))).toEqual([]);
    expect(trophiesCompletedBy(demo, 'c2-card-3', lookup(['p-card-1', 'c1-card-2', 'c2-card-3'], { 30: 'synced' }))).toEqual([]);
  });

  it('reads how many items a trophy needs from its text', () => {
    expect(itemsNeeded('Find all the Charms', 18)).toBe(18);
    expect(itemsNeeded('Solve five Nursery Rhyme puzzles', 17)).toBe(5);
    expect(itemsNeeded('[Tape 1] Completed 20% of all Collectible Memoirs.', 104)).toBe(21);
    expect(itemsNeeded('Relax on all 6 benches', 6)).toBe(6);
    expect(itemsNeeded('Take optional photo #10 in Episode 1: Chrysalis', 1)).toBe(1);
    expect(itemsNeeded('Collect all 8 Burner Phones', 5)).toBeNull();
  });

  it('asks at the count in the trophy text, once', () => {
    const text = () => 'Find two cards';
    expect(trophiesCompletedBy(demo, 'c1-card-2', lookup(['p-card-1', 'c1-card-2']), text)).toEqual([30]);
    expect(trophiesCompletedBy(demo, 'c2-card-3', lookup(['p-card-1', 'c1-card-2', 'c2-card-3']), text)).toEqual([]);
  });

  it('never asks when the guide marks the list incomplete', () => {
    const g = clone();
    g.trophyTips = [...(g.trophyTips ?? []).filter((t) => t.trophyId !== 30), { trophyId: 30, tip: 'x', incompleteList: true }];
    expect(trophiesCompletedBy(g, 'c2-card-3', lookup(['p-card-1', 'c1-card-2', 'c2-card-3']))).toEqual([]);
  });
});

describe('video links and search', () => {
  it('makes YouTube links that start at the right second', () => {
    expect(videoLink('https://www.youtube.com/watch?v=abc123', 252)).toBe('https://youtu.be/abc123?t=252');
    expect(videoLink('https://youtu.be/abc123')).toBe('https://youtu.be/abc123');
    expect(formatTimestamp(252)).toBe('4:12');
    expect(formatTimestamp(3723)).toBe('1:02:03');
  });

  it('search ignores case, accents and word order', () => {
    expect(matches("Saints' Card: San Bernardo", 'bernardo card')).toBe(true);
    expect(matches('Čakovec café', 'cakovec cafe')).toBe(true);
    expect(matches('Newspaper', 'card')).toBe(false);
  });

  it('finds games the way he says them', () => {
    const games = (JSON.parse(readFileSync(new URL('../config/games.json', import.meta.url), 'utf8')) as { games: { slug: string; name: string }[] }).games;
    const find = (q: string) => findGames(games, q).map((g) => g.slug);
    const wanted: [string, string][] = [
      ['assassins creed', 'assassins-creed-iii'], ["assassin's creed 3", 'assassins-creed-iii'], ['asassin', 'assassins-creed-iii'], ['ac3', 'assassins-creed-iii'],
      ['gta', 'grand-theft-auto-vi'], ['GTA 6', 'grand-theft-auto-vi'], ['alan wake 2', 'alan-wake-2'], ['mafia 3', 'mafia-iii'], ['watchdogs', 'watch-dogs'], ['watch dogs two', 'watch-dogs-2'],
      ['astrobot', 'astro-bot'], ['outerworlds', 'the-outer-worlds'], ['indiana jons', 'indiana-jones'], ['kina', 'kena'], ['dishonoured', 'dishonored-2'],
      ['plague tail', 'plague-tale-requiem'], ['directive eighty twenty', 'directive-8020'], ['directive 80 20', 'directive-8020'], ['cyber punk', 'cyberpunk-2077'],
      ['double exposure', 'life-is-strange-double-exposure'],
    ];
    const missed = wanted.filter(([q, slug]) => !find(q).some((s) => s === slug || s.includes(slug)));
    expect(missed.map(([q]) => `${q}: ${find(q).join(', ')}`)).toEqual([]);
    expect(find('mafia 3')).toHaveLength(1);
    expect(find('watch dogs two')).toHaveLength(1);
    expect(find('zelda')).toEqual([]);
  });

  it('finds guide items with a missing space, a typing mistake or the game name', () => {
    const box = searchable('Safe Box 12 Safe', 'Behind the desk');
    const game = searchable('Pragmata');
    expect(matchesInGame(box, game, 'safebox 12')).toBe(true);
    expect(matchesInGame(box, game, 'pragmata safe box 12')).toBe(true);
    expect(matchesInGame(box, game, 'pragmata')).toBe(false);
    expect(matchesInGame(box, game, 'mafia safe box 12')).toBe(false);
    expect(matchesInGame(searchable('Escape Hatch'), game, 'escape hach')).toBe(false);
    expect(matchesInGame(searchable('Escape Hatch'), game, 'escape hach', true)).toBe(true);
  });
});

describe('missable choices and trophy tips', () => {
  const choice = { id: 'x', kind: 'step', name: 'Answer her', choice: { pick: 'Stay', flags: ['missable'] } } as unknown as GuideItem;
  it('counts a choice that can lose a trophy as an open missable', () => {
    const section = { id: 's', title: 'S', items: [choice, { id: 'y', kind: 'step', name: 'Walk' }] } as unknown as GuideSection;
    const none = { itemTicked: () => false, trophy: () => 'missing' as const };
    expect(openMissables(section, none).map((i) => i.id)).toEqual(['x']);
    expect(openMissables(section, { ...none, itemTicked: () => true })).toEqual([]);
  });
  it('says "not confirmed" once', () => {
    expect(whereText({ ...choice, where: 'By the door.' })).toBe('Pick: Stay. By the door.');
    expect(whereText({ id: 'z', kind: 'trophy', name: 'Z', where: 'In the hall.', locationConfirmed: false } as GuideItem)).toBe('Location not confirmed. In the hall.');
    expect(whereText({ id: 'z', kind: 'trophy', name: 'Z', where: 'Spot not confirmed.', locationConfirmed: false } as GuideItem)).toBe('Spot not confirmed.');
  });
});
