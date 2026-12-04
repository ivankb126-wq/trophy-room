// Where "Back" goes: the last screen before this one, not always the games list.
// Opening a game from Up Next or Search and tapping Back returns there.

const trail: string[] = [];

/** Called on start and on every screen change. */
export function noteScreen(hash: string): void {
  const h = hash || '#/';
  if (trail[trail.length - 1] !== h) trail.push(h);
  if (trail.length > 60) trail.shift();
}

/** The most recent screen that `isHere` does not count as this one, else the games list. */
export function backTarget(isHere: (hash: string) => boolean): string {
  for (let i = trail.length - 1; i >= 0; i--) {
    const h = trail[i]!;
    if (!isHere(h) && !h.startsWith('#/renew-token')) return h;
  }
  return '#/';
}

/** Back from a game: skips its own tabs, chapters and items. */
export const backFromGame = (slug: string) =>
  backTarget((h) => h.replace(/^#\/?/, '').split('/').map(decodeURIComponent).slice(0, 2).join('/') === `game/${slug}`);

/** Back from a page like Settings: skips that page. */
export const backFromPage = (name: string) => backTarget((h) => h.replace(/^#\/?/, '').split('/')[0] === name);

/** For tests. */
export function resetTrail(): void {
  trail.length = 0;
}
