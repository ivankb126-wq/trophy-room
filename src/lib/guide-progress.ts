// Pure guide logic: which items count as done, chapter progress, collectible sets.
// Ticks are looked up by id, so they survive guide updates (reordering, new items).

import type { Guide, GuideItem, GuideRun, GuideSection } from '../shared/guide-types.ts';
import type { TrophyState } from './trophies.ts';

export interface Lookup {
  /** Ivan ticked this item by hand. */
  itemTicked(id: string): boolean;
  /** State of a PSN trophy (synced, manual or missing). */
  trophy(trophyId: number): TrophyState;
  /**
   * The trophy is synced and its text says it needs the whole set ("Find all..."),
   * so every collectible linked to it is done. Not for partial ones ("Solve five", "20%").
   */
  provesSet?(trophyId: number): boolean;
}

export type ItemStatus =
  /** A trophy step whose trophies Sony has confirmed. */
  | 'synced'
  /** Ticked by hand. */
  | 'ticked'
  /** A trophy step whose trophies are ticked by hand but not synced yet. */
  | 'manual-trophy'
  | 'open';

export function itemStatus(item: GuideItem, lookup: Lookup): ItemStatus {
  const trophies = item.kind === 'trophy' || item.kind === 'step' ? (item.trophyIds ?? []) : [];
  if (trophies.length && trophies.every((t) => lookup.trophy(t) === 'synced')) return 'synced';
  if (item.kind === 'collectible' && (item.trophyIds ?? []).some((t) => lookup.provesSet?.(t))) return 'synced';
  if (lookup.itemTicked(item.id)) return 'ticked';
  if (item.kind === 'trophy' && trophies.length && trophies.every((t) => lookup.trophy(t) !== 'missing')) return 'manual-trophy';
  return 'open';
}

export interface ItemBlock {
  heading?: string;
  note?: string;
  items: GuideItem[];
}

/** Splits a chapter's items into blocks at each `heading`. */
export function itemBlocks(section: GuideSection): ItemBlock[] {
  const blocks: ItemBlock[] = [];
  for (const item of section.items) {
    if (item.heading || !blocks.length) blocks.push({ heading: item.heading, note: item.headingNote, items: [] });
    blocks[blocks.length - 1]!.items.push(item);
  }
  return blocks;
}

/** "Find all the Charms" proves the whole set; "Solve five puzzles" or "20% of all" does not. */
export function provesWholeSet(t: { name: string; detail: string }): boolean {
  const text = `${t.name} ${t.detail}`;
  if (/\d\s*%/.test(text)) return false;
  return /\b(all|every|each)\b/i.test(text);
}

export const isDone = (s: ItemStatus) => s !== 'open';

export interface Progress {
  done: number;
  total: number;
}

export function sectionProgress(section: GuideSection, lookup: Lookup): Progress {
  const done = section.items.filter((i) => isDone(itemStatus(i, lookup))).length;
  return { done, total: section.items.length };
}

export function guideProgress(guide: Guide, lookup: Lookup): Progress {
  return guide.sections.reduce(
    (acc, s) => {
      const p = sectionProgress(s, lookup);
      return { done: acc.done + p.done, total: acc.total + p.total };
    },
    { done: 0, total: 0 },
  );
}

export const isFinished = (p: Progress) => p.total > 0 && p.done === p.total;

/** The run (playthrough) a section belongs to, when the guide has runs. */
export function runOf(guide: Guide, section: GuideSection): GuideRun | undefined {
  return section.run ? guide.runs?.find((r) => r.id === section.run) : undefined;
}

/** The sections shown under one run (all sections when the guide has no runs). */
export function sectionsInRun(guide: Guide, runId: string | undefined): GuideSection[] {
  return guide.runs && runId ? guide.sections.filter((s) => s.run === runId) : guide.sections;
}

/** "Run 2 · Episode 5: Mr. Williams" when the guide has runs, else just the title. */
export function sectionName(guide: Guide, section: GuideSection): string {
  const run = runOf(guide, section);
  return run ? `${run.short} · ${section.title}` : section.title;
}

/** The first chapter with something left to do (or the last one when all are done). */
// Any-time sections (Shelter, Free Ride) are never "where you are" in the story,
// so the first unfinished story section wins over them.
export function firstUnfinishedSection(guide: Guide, lookup: Lookup): GuideSection {
  const unfinished = guide.sections.filter((s) => !isFinished(sectionProgress(s, lookup)));
  return unfinished.find((s) => !s.anyTime) ?? unfinished[0] ?? guide.sections[guide.sections.length - 1]!;
}

export interface Located {
  item: GuideItem;
  section: GuideSection;
}

export function allItems(guide: Guide): Located[] {
  return guide.sections.flatMap((section) => section.items.map((item) => ({ item, section })));
}

export function findItem(guide: Guide, id: string): Located | undefined {
  return allItems(guide).find((l) => l.item.id === id);
}

export interface CollectibleGroup {
  category: string;
  entries: Located[];
}

/** Collectibles grouped by type ("Newspapers"), types in the order you first meet them. */
export function collectibleGroups(guide: Guide): CollectibleGroup[] {
  const groups = new Map<string, Located[]>();
  for (const l of allItems(guide)) {
    if (l.item.kind !== 'collectible') continue;
    const cat = l.item.category ?? 'Other';
    groups.set(cat, [...(groups.get(cat) ?? []), l]);
  }
  return [...groups].map(([category, entries]) => ({ category, entries }));
}

/** The text of a guide card, saying so when no source confirmed the spot (unless the text already does). */
export function whereText(item: GuideItem | undefined): string | undefined {
  if (!item) return undefined;
  const pick = item.choice ? `Pick: ${item.choice.pick}.` : '';
  const text = [pick, item.where].filter(Boolean).join(' ');
  if (item.locationConfirmed !== false || /not confirmed/i.test(text)) return text || undefined;
  return `Location not confirmed. ${text}`.trim();
}

/** Marked missable, or a choice whose other option locks a trophy out. */
export const isMissable = (item: GuideItem): boolean => Boolean(item.missable || item.choice?.flags?.includes('missable'));

/** Items in a chapter that are missable and still open. */
export function openMissables(section: GuideSection, lookup: Lookup): GuideItem[] {
  return section.items.filter((i) => isMissable(i) && !isDone(itemStatus(i, lookup)));
}

/** Items linked to a trophy: from the trophy tip, or items listing the trophy id. */
export function itemsForTrophy(guide: Guide, trophyId: number): Located[] {
  const tip = guide.trophyTips?.find((t) => t.trophyId === trophyId);
  const ids = new Set(tip?.itemIds ?? []);
  return allItems(guide).filter((l) => ids.has(l.item.id) || (l.item.trophyIds ?? []).includes(trophyId));
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];

/**
 * How many of the `listed` guide items a trophy needs, read from its text:
 * "Solve five puzzles" -> 5, "20% of all memoirs" -> 20% of the list, "Find all charms" -> the whole list.
 * null when the text asks for more than the guide lists (the list is missing some).
 * Numbers that only name a place ("photo #3", "Episode 2", "[Tape 1]") are ignored.
 */
export function itemsNeeded(text: string, listed: number): number | null {
  const clean = text.replace(/#\s*\d+|\b(episode|chapter|tape|act|part|level|scene|day)\s+\d+/gi, ' ');
  const pct = clean.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pct) return Math.max(1, Math.ceil((Number(pct[1]) / 100) * listed));
  const digits = clean.match(/\b(\d{1,4})\b/);
  const word = clean.toLowerCase().match(new RegExp(`\\b(${NUMBER_WORDS.slice(2).join('|')})\\b`));
  const n = digits ? Number(digits[1]) : word ? NUMBER_WORDS.indexOf(word[1]!) : null;
  if (n === null || n <= 0) return listed;
  if (n > listed) return null;
  return /\b(all|every|each)\b/i.test(clean) ? listed : n;
}

/**
 * After ticking `itemId`, the trophies that this tick has just completed but which are not
 * earned yet ("That should unlock X. Tick the trophy?"). Counts come from the trophy text
 * when `trophyText` is given ("five", "20%"), else every linked collectible must be done.
 * Never for a trophy whose guide list is marked incomplete.
 */
export function trophiesCompletedBy(guide: Guide, itemId: string, lookup: Lookup, trophyText?: (trophyId: number) => string | undefined): number[] {
  const located = findItem(guide, itemId);
  if (!located) return [];
  return (located.item.trophyIds ?? []).filter((t) => {
    if (lookup.trophy(t) !== 'missing') return false;
    if (guide.trophyTips?.find((x) => x.trophyId === t)?.incompleteList) return false;
    const linked = itemsForTrophy(guide, t).filter((l) => l.item.kind === 'collectible');
    const need = itemsNeeded(trophyText?.(t) ?? '', linked.length);
    if (need === null) return false;
    // Exactly at the count: asked once when the tick reaches it, not again on every later tick.
    return linked.filter((l) => isDone(itemStatus(l.item, lookup))).length === need;
  });
}

/** "4:12" or "1:02:03". */
export function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** YouTube link that starts at the given second (opens the YouTube app on the iPhone). */
export function videoLink(url: string, startSeconds?: number): string {
  let id: string | null = null;
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') id = u.pathname.slice(1);
    else if (u.hostname.endsWith('youtube.com')) id = u.searchParams.get('v') ?? u.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? null;
  } catch {
    return url;
  }
  if (!id) return url;
  return `https://youtu.be/${id}${startSeconds ? `?t=${startSeconds}` : ''}`;
}

/** "PowerPyx" from https://www.powerpyx.com/..., for "Open on powerpyx.com". */
export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^(www|images|img|cdn|static)\./, '');
  } catch {
    return 'the site';
  }
}
