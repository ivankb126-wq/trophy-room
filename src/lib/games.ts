import type { GradeCounts, TrackedGame } from '../shared/psn-types.ts';

export function total(c?: GradeCounts): number {
  return c ? c.platinum + c.gold + c.silver + c.bronze : 0;
}

export function hasPlatinum(g: TrackedGame): boolean {
  return (g.defined?.platinum ?? 0) > 0 && (g.earned?.platinum ?? 0) > 0;
}

export function hasData(g: TrackedGame): boolean {
  return Boolean(g.npCommunicationId && g.defined);
}

/**
 * "Closest to platinum": games still missing the platinum, highest progress first,
 * then games with the platinum, then games with no trophy data.
 */
export function sortClosestToPlatinum(games: TrackedGame[]): TrackedGame[] {
  const rank = (g: TrackedGame) => (!hasData(g) ? 2 : hasPlatinum(g) ? 1 : 0);
  return [...games].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (b.progress ?? 0) - (a.progress ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

export type GamesSort = 'closest' | 'played' | 'az';

/** Most recently played first (falls back to the last trophy date). */
export function sortLastPlayed(games: TrackedGame[]): TrackedGame[] {
  const when = (g: TrackedGame) => g.lastPlayedAt ?? g.lastTrophyAt ?? '';
  return [...games].sort((a, b) => when(b).localeCompare(when(a)) || a.name.localeCompare(b.name));
}

export function sortAZ(games: TrackedGame[]): TrackedGame[] {
  return [...games].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export function sortGames(games: TrackedGame[], sort: GamesSort): TrackedGame[] {
  if (sort === 'played') return sortLastPlayed(games);
  if (sort === 'az') return sortAZ(games);
  return sortClosestToPlatinum(games);
}

/**
 * Two letters for the cover fallback, from the part before a colon, ignoring "The":
 * "A Plague Tale: Requiem" -> "AP", "The Outer Worlds" -> "OW", "Kena: Bridge of Spirits" -> "KE".
 */
export function initials(name: string): string {
  const words = (name.split(':')[0] ?? name)
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && w.toLowerCase() !== 'the');
  const [first = '?', second] = words;
  if (second && /^[A-Za-z]/.test(second)) return (first[0]! + second[0]!).toUpperCase();
  return first.slice(0, 2).toUpperCase();
}

/** "today, 18:04", "yesterday, 06:10" or "3 Dec, 18:04". */
export function formatSyncTime(iso: string, now: Date = new Date(), timeZone?: string): string {
  const d = new Date(iso);
  const day = (x: Date) => x.toLocaleDateString('en-CA', { timeZone });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(now)) return `today, ${time}`;
  if (day(d) === day(yesterday)) return `yesterday, ${time}`;
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone });
  return `${date}, ${time}`;
}

/** "3 Dec" this year, "3 Dec 2024" otherwise. */
export function formatDay(iso: string, now: Date = new Date(), timeZone?: string): string {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
    timeZone,
  });
}
