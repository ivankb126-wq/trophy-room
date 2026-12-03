import type { GameTrophiesFile, TitlesFile } from '../shared/psn-types.ts';

const base = import.meta.env.BASE_URL;

export async function loadTitles(): Promise<TitlesFile> {
  const res = await fetch(`${base}data/psn/titles.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as TitlesFile;
}

const gameCache = new Map<string, Promise<GameTrophiesFile>>();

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
