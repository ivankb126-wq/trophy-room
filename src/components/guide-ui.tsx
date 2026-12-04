import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GuideImage, GuideVideo } from '../shared/guide-types.ts';
import { formatTimestamp, siteName, videoLink } from '../lib/guide-progress.ts';
import { addScreenshot, removeScreenshot, type Screenshot } from '../lib/store.ts';
import { WarningIcon } from './ui.tsx';

// ---- Progress bar and missable banner --------------------------------------

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const p = total ? Math.round((done / total) * 100) : 0;
  return (
    <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      <div class="progress-fill" style={{ width: `${p}%` }} />
    </div>
  );
}

export function MissableBanner({ text, label = 'Missable!' }: { text: string; label?: string }) {
  return (
    <div class="missable-banner" role="note">
      <WarningIcon size={26} />
      <div>
        <p class="missable-label">{label}</p>
        <p class="missable-text">{text}</p>
      </div>
    </div>
  );
}

// ---- Photos ----------------------------------------------------------------

/** A guide picture or one of Ivan's own screenshots. */
export interface Photo {
  src: string;
  caption: string;
  credit?: string;
  sourcePage?: string;
  /** Set for Ivan's own screenshots (can be deleted). */
  mineKey?: string;
}

export function photosFor(images: GuideImage[] | undefined, mine: Screenshot[]): Photo[] {
  return [
    ...(images ?? []).map((i) => ({ src: i.url, caption: i.caption, credit: i.credit, sourcePage: i.sourcePage })),
    ...mine.map((s, n) => ({ src: s.url, caption: mine.length > 1 ? `mine ${n + 1}` : 'mine', mineKey: s.key })),
  ];
}

const TILTS = [-2, 1.5, -1, 2, -1.5, 1];
const TAPES = ['#7FD6F2', '#A89CF8', '#F48CC8'];

// Remembers pictures that failed, so the gallery shows the link straight away.
const failedSrc = new Set<string>();

/**
 * Some sites (Push Square) block their pictures inside other sites. Opening the picture
 * itself in Safari still works, like the Photo buttons in the old tracker.
 */
function OpenOnSite({ photo }: { photo: Photo }) {
  return photo.sourcePage ? (
    <a class="open-on-site" href={photo.src} target="_blank" rel="noreferrer">
      Open this picture on {siteName(photo.src)}
    </a>
  ) : (
    <span class="open-on-site">Picture not available</span>
  );
}

function Polaroid({ photo, index, onOpen }: { photo: Photo; index: number; onOpen: () => void }) {
  const [failed, setFailed] = useState(failedSrc.has(photo.src));
  const style = { '--tilt': `${TILTS[index % TILTS.length]}deg`, '--tape': TAPES[index % TAPES.length] };
  if (failed) {
    return (
      <a
        class="polaroid polaroid-link"
        style={style}
        href={photo.src}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
        aria-label={`Open picture on ${siteName(photo.src)}: ${photo.caption}`}
      >
        <span class="polaroid-photo">
          <span class="open-on-site">Open on {siteName(photo.src)}</span>
        </span>
        <span class="polaroid-caption">{photo.caption}</span>
      </a>
    );
  }
  return (
    <button
      type="button"
      class="polaroid"
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      aria-label={`Open picture: ${photo.caption}`}
    >
      <span class="polaroid-photo">
        <img
          src={photo.src}
          alt={photo.caption}
          loading="lazy"
          referrerpolicy="no-referrer"
          onError={() => {
            failedSrc.add(photo.src);
            setFailed(true);
          }}
        />
      </span>
      <span class="polaroid-caption">{photo.caption}</span>
    </button>
  );
}

export function Polaroids({ photos, onOpen }: { photos: Photo[]; onOpen: (index: number) => void }) {
  if (!photos.length) return null;
  return (
    <div class="polaroids">
      {photos.map((p, i) => (
        <Polaroid key={p.src} photo={p} index={i} onOpen={() => onOpen(i)} />
      ))}
    </div>
  );
}

// ---- Full-screen gallery with swipe and pinch zoom -------------------------

function ZoomableImage({ photo, onZoomChange }: { photo: Photo; onZoomChange: (zoomed: boolean) => void }) {
  const [failed, setFailed] = useState(failedSrc.has(photo.src));
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const gesture = useRef<{ dist: number; scale: number; x: number; y: number; px: number; py: number } | null>(null);
  const lastTap = useRef(0);

  const set = (next: { scale: number; x: number; y: number }) => {
    const scale = Math.min(4, Math.max(1, next.scale));
    const v = scale === 1 ? { scale, x: 0, y: 0 } : { ...next, scale };
    setView(v);
    onZoomChange(v.scale > 1);
  };

  if (failed) {
    return (
      <div class="gallery-failed">
        <p>This picture does not load here.</p>
        <OpenOnSite photo={photo} />
      </div>
    );
  }

  const dist = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);

  return (
    <div
      class="zoom-area"
      style={{ touchAction: view.scale > 1 ? 'none' : 'pan-x' }}
      onTouchStart={(e) => {
        const t = e.touches;
        if (t.length === 2) {
          gesture.current = { dist: dist(t), scale: view.scale, x: view.x, y: view.y, px: 0, py: 0 };
        } else if (t.length === 1) {
          const now = Date.now();
          if (now - lastTap.current < 300) {
            set(view.scale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2.5, x: 0, y: 0 });
            lastTap.current = 0;
          } else lastTap.current = now;
          gesture.current = { dist: 0, scale: view.scale, x: view.x, y: view.y, px: t[0]!.clientX, py: t[0]!.clientY };
        }
      }}
      onTouchMove={(e) => {
        const g = gesture.current;
        const t = e.touches;
        if (!g) return;
        if (t.length === 2 && g.dist) {
          e.preventDefault();
          set({ scale: g.scale * (dist(t) / g.dist), x: g.x, y: g.y });
        } else if (t.length === 1 && view.scale > 1) {
          e.preventDefault();
          set({ scale: view.scale, x: g.x + (t[0]!.clientX - g.px), y: g.y + (t[0]!.clientY - g.py) });
        }
      }}
      onTouchEnd={(e) => {
        if (e.touches.length === 0) gesture.current = null;
      }}
      onDblClick={() => set(view.scale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2.5, x: 0, y: 0 })}
    >
      <img
        src={photo.src}
        alt={photo.caption}
        referrerpolicy="no-referrer"
        draggable={false}
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        onError={() => {
          failedSrc.add(photo.src);
          setFailed(true);
        }}
      />
    </div>
  );
}

export function Gallery(props: { photos: Photo[]; start: number; onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(props.start);
  const [zoomed, setZoomed] = useState(false);

  useLayoutEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = props.start * el.clientWidth;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
      const el = track.current;
      if (el && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        el.scrollBy({ left: (e.key === 'ArrowRight' ? 1 : -1) * el.clientWidth, behavior: 'smooth' });
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, []);

  const photo = props.photos[index];
  return (
    <div class="gallery" role="dialog" aria-modal="true" aria-label="Pictures">
      <div class="gallery-top">
        <span class="gallery-count">
          {index + 1} of {props.photos.length}
        </span>
        <button type="button" class="gallery-close" onClick={props.onClose} aria-label="Close pictures">
          ✕
        </button>
      </div>
      <div
        class="gallery-track"
        ref={track}
        style={{ overflowX: zoomed ? 'hidden' : 'auto' }}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {props.photos.map((p) => (
          <div class="gallery-slide" key={p.src}>
            <ZoomableImage photo={p} onZoomChange={setZoomed} />
          </div>
        ))}
      </div>
      {photo ? (
        <div class="gallery-info">
          <p class="gallery-caption">{photo.caption}</p>
          {photo.mineKey ? (
            <p class="gallery-credit">
              Your screenshot, saved on this phone.{' '}
              <button
                type="button"
                class="link-button"
                onClick={() => {
                  if (confirm('Delete this screenshot from the phone?')) {
                    removeScreenshot(photo.mineKey!);
                    props.onClose();
                  }
                }}
              >
                Delete it
              </button>
            </p>
          ) : (
            <p class="gallery-credit">
              Picture: {photo.credit}
              {photo.sourcePage ? (
                <>
                  {' · '}
                  <a href={photo.sourcePage} target="_blank" rel="noreferrer">
                    {siteName(photo.sourcePage)}
                  </a>
                </>
              ) : null}
            </p>
          )}
          <p class="gallery-hint">Pinch or double-tap to zoom. Swipe for the next picture.</p>
        </div>
      ) : null}
    </div>
  );
}

// ---- Video button ----------------------------------------------------------

export function VideoButton({ video, label }: { video: GuideVideo; label?: string }) {
  const text = label ?? (video.startSeconds ? `Video at ${formatTimestamp(video.startSeconds)}` : 'Video');
  return (
    <a class="button-video" href={videoLink(video.url, video.startSeconds)} target="_blank" rel="noreferrer" title={`Video by ${video.credit}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 4v16l14-8z" fill="currentColor" />
      </svg>
      {text}
    </a>
  );
}

/**
 * Opens a YouTube search (the YouTube app on iPhone), for one whole chapter or one type of collectible,
 * so there is no need for a video per item.
 */
export function youtubeSearchUrl(...words: string[]): string {
  const query = words
    .join(' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

export function FindVideoButton({ url, label }: { url: string; label: string }) {
  return (
    <a class="button-video find-video" href={url} target="_blank" rel="noreferrer">
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 4v16l14-8z" fill="currentColor" />
      </svg>
      {label}
    </a>
  );
}

// ---- Add my screenshot -----------------------------------------------------

/** Shrinks big photos (max 1600 px, JPEG) so they do not fill the phone or the backup. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export function AddScreenshotButton({ slug, itemId }: { slug: string; itemId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        class="button-dashed"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          input.current?.click();
        }}
      >
        {busy ? 'Saving...' : 'Add my screenshot'}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onClick={(e) => e.stopPropagation()}
        onChange={async (e) => {
          const el = e.currentTarget;
          const file = el.files?.[0];
          el.value = '';
          if (!file) return;
          setBusy(true);
          try {
            await addScreenshot(slug, itemId, await shrink(file));
          } catch (err) {
            alert(`Could not save the screenshot: ${(err as Error).message}`);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
