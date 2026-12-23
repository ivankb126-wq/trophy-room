// Scroll position per screen, so coming back to a screen returns to the same spot,
// also when its content loads a moment later and after the phone has closed the app.

const memory = new Map<string, number>();
const STORAGE_KEY = 'lastScroll';
let stop: (() => void) | null = null;

export function rememberScroll(key: string): void {
  memory.set(key, window.scrollY);
}

/** Written when the app goes to the background: the phone may close it there. */
export function saveScroll(key: string): void {
  rememberScroll(key);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ key, y: Math.round(window.scrollY) }));
  } catch {
    // Private mode: the position is only kept while the app is open.
  }
}

/** On a fresh start: the position of the screen he was on last time. */
export function loadSavedScroll(): void {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { key?: unknown; y?: unknown } | null;
    if (saved && typeof saved.key === 'string' && typeof saved.y === 'number') memory.set(saved.key, saved.y);
  } catch {
    // Nothing usable saved.
  }
}

/**
 * Scrolls to where this screen was. The page is often still short ("Loading the guide..."), so it
 * keeps trying while the page grows, until it is settled or he touches the screen.
 */
export function restoreScroll(key: string): void {
  stop?.();
  const y = memory.get(key) ?? 0;
  window.scrollTo(0, y);
  if (y <= 0) return;

  const events = ['touchstart', 'pointerdown', 'wheel', 'keydown'] as const;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const again = () => {
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    // Reached: hold it a little longer, because the trophy data can still move things.
    if (Math.abs(window.scrollY - y) <= 1) settle ??= setTimeout(() => stop?.(), 1500);
  };
  const observer = new ResizeObserver(again);
  const giveUp = setTimeout(() => stop?.(), 10000);
  stop = () => {
    observer.disconnect();
    clearTimeout(giveUp);
    clearTimeout(settle);
    for (const e of events) window.removeEventListener(e, cancel);
    stop = null;
  };
  const cancel = () => stop?.();
  for (const e of events) window.addEventListener(e, cancel, { passive: true });
  observer.observe(document.body);
}
