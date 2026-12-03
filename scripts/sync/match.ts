import type { TrophyTitle } from 'psn-api';
import type { MatchKind } from '../../src/shared/psn-types.ts';

export interface GameConfig {
  slug: string;
  name: string;
  aliases?: string[];
  /** "PS5" or "PS4". Only needed when a game has a trophy list on both. */
  platform?: string;
  /** Pinned PSN trophy list id (NPWR...). Wins over name matching. */
  npCommunicationId?: string;
  group?: string;
}

export interface GamesConfig {
  psnId: string;
  games: GameConfig[];
}

export interface Resolution {
  match: MatchKind;
  title?: TrophyTitle;
  candidates?: TrophyTitle[];
}

const ROMAN: Record<string, string> = {
  ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9',
};

/**
 * Turns a game name into a comparable form:
 * "Watch_Dogs®" -> "watch dogs", "Alan Wake II" -> "alan wake 2",
 * "Lost Records: Bloom & Rage" -> "lost records bloom and rage".
 */
export function normalizeName(name: string): string {
  return name
    .replace(/[™®©]/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => ROMAN[word] ?? word)
    .join(' ');
}

function earnedTotal(title: TrophyTitle): number {
  const e = title.earnedTrophies;
  return e.platinum + e.gold + e.silver + e.bronze;
}

function platformMatches(title: TrophyTitle, platform?: string): boolean {
  if (!platform) return true;
  return title.trophyTitlePlatform.toUpperCase().split(',').includes(platform.toUpperCase());
}

function wordOverlap(a: string, b: string): number {
  const wa = new Set(a.split(' '));
  const wb = new Set(b.split(' '));
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / Math.max(wa.size, wb.size);
}

/** Finds the PSN trophy list for one tracked game. */
export function resolveGame(game: GameConfig, titles: TrophyTitle[]): Resolution {
  if (game.npCommunicationId) {
    const title = titles.find((t) => t.npCommunicationId === game.npCommunicationId);
    return title ? { match: 'pinned', title } : { match: 'not-found' };
  }

  const wanted = new Set([game.name, ...(game.aliases ?? [])].map(normalizeName));
  const exact = titles.filter(
    (t) => wanted.has(normalizeName(t.trophyTitleName)) && platformMatches(t, game.platform),
  );

  if (exact.length === 1) return { match: 'name', title: exact[0] };
  if (exact.length > 1) {
    // Same name more than once (for example a PS4 and a PS5 list): take the one
    // Ivan has played most, and report it so the id can be pinned in the config.
    const sorted = [...exact].sort((a, b) => earnedTotal(b) - earnedTotal(a));
    return { match: 'ambiguous', title: sorted[0], candidates: sorted };
  }

  // Nothing matched exactly. Never guess: list similar names so the right id can be pinned.
  const target = normalizeName(game.name);
  const similar = titles
    .map((t) => ({ t, score: wordOverlap(target, normalizeName(t.trophyTitleName)) }))
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.t);
  return { match: 'not-found', candidates: similar.length ? similar : undefined };
}
