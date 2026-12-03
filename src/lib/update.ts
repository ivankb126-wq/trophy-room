// Notices when a new version of the app has been published, so Ivan is never stuck on an old one.

/** True when the published page loads a different app script than the one running now. */
export async function newVersionAvailable(): Promise<boolean> {
  const running = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src;
  if (!running) return false; // Local test build.
  const res = await fetch(`${import.meta.env.BASE_URL}?v=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return false;
  const published = (await res.text()).match(/assets\/index-[^"']+\.js/)?.[0];
  return Boolean(published && !running.endsWith(published));
}

export function registerOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
}
