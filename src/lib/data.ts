import type { GameTrophiesFile, TitlesFile } from '../shared/psn-types.ts';

const base = import.meta.env.BASE_URL;

export async function loadTitles(): Promise<TitlesFile> {
  const res = await fetch(`${base}data/psn/titles.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as TitlesFile;
}

const gameCache = new Map<string, Promise<GameTrophiesFile>>();
let version = 0;

/** Changes when a newer sync arrived, so open screens load their trophies again. */
export const trophyVersion = () => version;

export function forgetTrophies(): void {
  gameCache.clear();
  version++;
}

export function loadGameTrophies(npCommunicationId: string): Promise<GameTrophiesFile> {
  let p = gameCache.get(npCommunicationId);
  if (!p) {
    p = fetch(`${base}data/psn/${npCommunicationId}.json`, { cache: 'no-cache' }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<GameTrophiesFile>;
    });
    p.catch(() => gameCache.delete(npCommunicationId));
    gameCache.set(npCommunicationId, p);
  }
  return p;
}
