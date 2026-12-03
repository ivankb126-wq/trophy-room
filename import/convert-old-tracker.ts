// One-off conversion of Ivan's old "Old Country Trophy Tracker" page into a guide.
//
//   node import/convert-old-tracker.ts <trophy list json> > guides/mafia-the-old-country/guide.json
//
// The tracker keeps its data in two JavaScript arrays (`chapters` and `pl`). This script runs
// only that data part of the page in a sandbox, then maps it to guide.json. Trophy ids come
// from the synced trophy list, matched by name.

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import type { Guide, GuideImage, GuideItem, GuideSection, TrophyTip } from '../src/shared/guide-types.ts';
import type { GameTrophiesFile } from '../src/shared/psn-types.ts';

type Tag = 'trophy' | 'col' | 'opt' | null;
type TrackerItem = [key: string, title: string, tag: Tag, desc: string, photos: string[], plKey?: string];
interface TrackerChapter {
  n: number;
  name: string;
  page: string;
  sections: { h: string; warn?: string; items: TrackerItem[] }[];
}
interface TrackerGroup {
  h: string;
  items: [key: string, name: string, desc: string][];
}

const html = readFileSync(new URL('./old-country-trophy-tracker.html', import.meta.url), 'utf8');
const trophyFile = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as GameTrophiesFile;

const script = html.slice(html.indexOf('const PS='), html.indexOf('const defaults='));
const { chapters, pl } = runInNewContext(`${script};({ chapters, pl })`) as { chapters: TrackerChapter[]; pl: TrackerGroup[] };

// ---- Trophy ids by name ----------------------------------------------------

const norm = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const idByName = new Map(trophyFile.trophies.map((t) => [norm(t.name), t.id]));
const plName = new Map(pl.flatMap((g) => g.items.map(([key, name]) => [key, name] as const)));
const plDesc = new Map(pl.flatMap((g) => g.items.map(([key, , desc]) => [key, desc] as const)));

function trophyId(plKey: string): number {
  const name = plName.get(plKey);
  const id = name === undefined ? undefined : idByName.get(norm(name));
  if (id === undefined) throw new Error(`No trophy named "${name}" (${plKey}) in the synced list.`);
  return id;
}

// ---- Items -----------------------------------------------------------------

const itemId = (key: string) => key.replace(/_/g, '-');

function category(title: string): string | undefined {
  if (title.startsWith('Mystery Fox')) return 'Mystery Fox';
  if (title.startsWith('Trinacria coin')) return 'Trinacria coin';
  if (title.includes(':')) return title.split(':')[0]!.trim();
  return undefined;
}

function images(photos: string[], page: string): GuideImage[] {
  return photos.map((url, i) => ({
    url,
    caption: photos.length > 1 ? `photo ${i + 1}` : 'photo',
    credit: 'Push Square',
    sourcePage: page,
  }));
}

// Steps that are story beats, not part of a trophy route.
const STORY_STEPS = new Set(['c5_tie', 'c5_shoot']);

const sections: GuideSection[] = chapters.map((c) => {
  const items: GuideItem[] = [];
  for (const s of c.sections) {
    // The trophy a walkthrough block works toward (not the chapter-end trophy).
    const routeTrophy = s.items.find((i) => i[2] === 'trophy' && i[5] && !/^p_c\d+$/.test(i[5]))?.[5];
    s.items.forEach(([key, title, tag, desc, photos, plKey], n) => {
      const cat = category(title);
      const item: GuideItem = { id: itemId(key), kind: 'optional', name: title };
      if (n === 0) {
        item.heading = s.h;
        if (s.warn) item.headingNote = s.warn;
      }
      if (tag === 'trophy') {
        item.kind = 'trophy';
        if (plKey) item.trophyIds = [trophyId(plKey)];
      } else if (tag === 'col' || (tag === 'opt' && (title.startsWith('Charm:') || title.startsWith('Trinacria coin')))) {
        item.kind = 'collectible';
        item.category = cat ?? 'Other';
      } else if (tag === null) {
        item.kind = 'step';
        if (routeTrophy && !STORY_STEPS.has(key)) item.trophyIds = [trophyId(routeTrophy)];
      }
      item.where = desc;
      if (photos.length) item.images = images(photos, c.page);
      if (key === 'c3_safe') {
        item.missable = true;
        item.missableNote = 'Reading the Farmer\'s Romantic Poem first locks you out. If that happens, use Chapter Replay.';
      }
      // Reorder keys for a tidy file.
      const { id, kind, heading, headingNote, name, category: ct, where, missable, missableNote, images: im, trophyIds } = item;
      items.push(
        JSON.parse(JSON.stringify({ id, kind, heading, headingNote, name, category: ct, where, missable, missableNote, images: im, trophyIds })) as GuideItem,
      );
    });
  }
  const section: GuideSection = {
    id: c.n === 0 ? 'prologue' : `chapter-${c.n}`,
    title: c.n === 0 ? `Prologue: ${c.name}` : `Chapter ${c.n}: ${c.name}`,
    short: c.n === 0 ? 'P' : String(c.n),
    items,
  };
  if (c.n === 3) {
    section.missableNote =
      "Open the citrus farm safe with 10-20-30 before you read the Farmer's Romantic Poem next to the doorway. It is the only missable trophy.";
  }
  return section;
});

// ---- Trophy tips -----------------------------------------------------------

const allItems = sections.flatMap((s) => s.items);
const itemsForTrophy = (id: number) => allItems.filter((i) => i.trophyIds?.includes(id)).map((i) => i.id);
const tips: TrophyTip[] = [];
const tip = (plKey: string, text: string, extra: Partial<TrophyTip> = {}) => {
  const id = trophyId(plKey);
  const linked = [...new Set([...itemsForTrophy(id), ...(extra.itemIds ?? [])])];
  tips.push({ trophyId: id, tip: text, ...extra, ...(linked.length ? { itemIds: linked } : {}) });
};

const FARM = 'Chapter 11 is the place: enemies there drop every weapon type, and restarting the checkpoint brings them back.';

tip('p_story', 'Finish the story on any difficulty. If you play on Hard, True Soldato pops at the same time.', { itemIds: ['c14-end'] });
tip('p_hard', 'Finish the story on Hard without ever lowering the difficulty. The Old Country pops with it.', { itemIds: ['c14-end'] });

// Chapter trophies: the tracker's own text for the trophy item.
for (const c of chapters) {
  for (const s of c.sections) {
    for (const [, , tag, desc, , plKey] of s.items) {
      if (tag !== 'trophy' || !plKey) continue;
      const where = c.n === 0 ? 'the Prologue' : `Chapter ${c.n}`;
      const text = /^p_c\d+$/.test(plKey) ? `Story trophy: pops when you finish ${where}.` : `${where}: ${desc}`;
      tip(plKey, text, plKey === 'p_safe' ? { missable: true } : {});
    }
  }
}

tip('p_collector', `Find all ${plDesc.get('p_collector')!.replace(/\.$/, '')}. The ones you find during the story are in the Chapters and Collectibles tabs; the rest are in Free Roam and not in this guide yet.`);
tip('p_foxall', 'Find all 50 Mystery Foxes. The story ones are listed in the Collectibles tab; the rest are in Free Roam and not in this guide yet.');
tip('p_fox1', 'Pops with your first Mystery Fox.', { itemIds: ['c3-fox'] });
tip('p_coin', 'Pops with your first Trinacria coin.', { itemIds: ['c3-coin1'] });
tip('p_paper', 'Pops with your first newspaper.', { itemIds: ['c1-opera'] });
tip('p_charm', 'Equip any charm in the rosary. Father Ciccone leaves the first one in Chapter 1.', { itemIds: ['c1-agata'] });
tip('p_blade', 'Do every knife special action 5 times with each knife class.');
for (const k of ['p_bomb', 'p_stealth', 'p_head', 'p_w1', 'p_w2', 'p_w3', 'p_w4', 'p_w5', 'p_w6']) {
  tip(k, `${plDesc.get(k)!.replace(/\.$/, '')}${k.startsWith('p_w') ? ' with this weapon' : ''}. ${FARM}`, { itemIds: ['c11-farm'] });
}
tip('p_crank', 'The broken-down car you crank at the start of Chapter 4 is the likely spot. If it does not pop there, crank any broken car later.', {
  itemIds: ['c4-crank'],
});
tip('p_buy', 'Buy all 7 cars from Pasquale.');

tips.sort((a, b) => a.trophyId - b.trophyId);

// ---- Guide -----------------------------------------------------------------

const pages = [...new Map(chapters.map((c) => [c.page, c])).values()];
const guide: Guide = {
  $schema: '../guide.schema.json',
  schemaVersion: 1,
  title: 'Mafia: The Old Country',
  npCommunicationId: trophyFile.npCommunicationId,
  platform: 'PS5',
  sectionLabel: 'Chapters',
  overview: {
    playthroughs: '1 on Hard, plus Chapter Replay for anything missed',
    missableTrophies: "1: Salvatore's Apprentice (Chapter 3)",
    difficultyTrophies: 'True Soldato: finish the story on Hard without lowering it',
    notes:
      'Converted from your old tracker. Pictures are Push Square\'s in-game screenshots of each spot. Collectibles save the moment you pick them up. This guide covers the story chapters; Free Roam collectibles and the DLC trophies are not in it yet.',
  },
  roadmap: [
    {
      id: 'stage-1',
      title: 'Stage 1: the story on Hard',
      steps: [
        { id: 's1-hard', text: 'Play the story on Hard and never lower the difficulty. The Old Country and True Soldato pop together at the end.' },
        { id: 's1-chapters', text: 'Follow the Chapters tab: the chapter trophies are easiest during the story.' },
        { id: 's1-safe', text: "Chapter 3: open the citrus farm safe before reading the poem (Salvatore's Apprentice, the only missable)." },
        { id: 's1-collectibles', text: 'Pick up the collectibles listed in each chapter as you go.' },
      ],
    },
    {
      id: 'stage-2',
      title: 'Stage 2: Chapter Replay cleanup',
      steps: [
        { id: 's2-replay', text: 'Replay any chapter for a trophy or collectible you missed.' },
        {
          id: 's2-farm',
          text: 'Farm the kill trophies in Chapter 11 by restarting checkpoints: the six Rare Weapons Expert trophies, Cold-Blooded, Bombas Away! and Secret Assassin.',
        },
        { id: 's2-blade', text: 'Live by the Blade: every knife special action 5 times with each knife class.' },
      ],
    },
    {
      id: 'stage-3',
      title: 'Stage 3: Free Roam',
      steps: [
        { id: 's3-collector', text: 'Find the remaining newspapers, Mystery Foxes, Saints\' Cards and photographs (The Collector, Mystery Fox Domination).' },
        { id: 's3-cars', text: 'Buy all 7 cars from Pasquale, and customise a car and a horse.' },
        { id: 's3-driving', text: 'Jump a car over 40 m, and drive at 120 km/h for 15 seconds.' },
      ],
    },
  ],
  sections,
  trophyTips: tips,
  sources: [
    ...pages.map((c) => ({
      title: `Push Square: ${c.n === 0 ? 'Prologue' : `Chapter ${c.n}`} (${c.name}) walkthrough`,
      url: c.page,
      kind: 'guide' as const,
    })),
    { title: 'Your Old Country Trophy Tracker (Claude artifact)', url: 'https://claude.ai/artifact/Jg1Pqzw4wtNmUjA1hanPNd', kind: 'other' },
  ],
};

process.stdout.write(`${JSON.stringify(guide, null, 2)}\n`);
