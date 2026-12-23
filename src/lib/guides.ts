// Guides are checked and written to data/guides/ at build time (scripts/guides/build.ts).
// The small index is loaded at start-up; a full guide is loaded when its game is opened.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { Guide, GuideIndexEntry, GuideIndexFile } from '../shared/guide-types.ts';

const base = import.meta.env.BASE_URL;
let index = new Map<string, GuideIndexEntry>();

export async function loadGuideIndex(): Promise<void> {
  try {
    const res = await fetch(`${base}data/guides/index.json`, { cache: 'no-cache' });
    if (!res.ok) return;
    const file = (await res.json()) as GuideIndexFile;
    index = new Map(file.guides.map((g) => [g.slug, g]));
  } catch {
    // No guides available (offline before first load): the app works without them.
  }
}

export function guideFor(slug: string): GuideIndexEntry | undefined {
  return index.get(slug);
}

export function allGuideEntries(): GuideIndexEntry[] {
  return [...index.values()];
}

const cache = new Map<string, Promise<Guide>>();

export function loadGuide(slug: string): Promise<Guide> {
  let p = cache.get(slug);
  if (!p) {
    p = fetch(`${base}data/guides/${slug}.json`, { cache: 'no-cache' }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<Guide>;
    });
    p.catch(() => cache.delete(slug));
    cache.set(slug, p);
  }
  return p;
}

export type Loaded<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; value: T };

/**
 * Loads something once per key and re-renders when it arrives. A new `version` loads it again
 * in the background: what is on screen stays until the new data is there.
 */
export function useLoaded<T>(key: string | undefined, load: (key: string) => Promise<T>, version = 0): Loaded<T> {
  const shownKey = useRef<string | undefined>(undefined);
  const [result, setResult] = useState<Loaded<T>>({ state: 'loading' });
  useEffect(() => {
    if (!key) {
      setResult({ state: 'error', message: 'nothing to load' });
      return;
    }
    let alive = true;
    const refresh = shownKey.current === key;
    if (!refresh) setResult({ state: 'loading' });
    load(key)
      .then((value) => {
        if (!alive) return;
        shownKey.current = key;
        setResult({ state: 'ready', value });
      })
      .catch((err: Error) => alive && !refresh && setResult({ state: 'error', message: err.message }));
    return () => {
      alive = false;
    };
  }, [key, version]);
  return result;
}
