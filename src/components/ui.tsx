import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { SyncStatus, TrackedGame } from '../shared/psn-types.ts';
import { SYNC_WORKFLOW_URL } from '../config.ts';
import { formatSyncTime, hasPlatinum, initials, isStale, tokenDaysOld, TOKEN_REMIND_DAYS } from '../lib/games.ts';
import { getSetting, setSetting } from '../lib/store.ts';

// ---- Icons (simple line icons, currentColor) -------------------------------

type IconProps = { size?: number };
const svg = (size: number, children: ComponentChildren) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const WarningIcon = ({ size = 22 }: IconProps) =>
  svg(
    size,
    <>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17v.5" />
    </>,
  );
export const CupIcon = ({ size = 24 }: IconProps) =>
  svg(
    size,
    <>
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8" />
    </>,
  );
export const ArrowIcon = ({ size = 24 }: IconProps) => svg(size, <path d="M5 12h14M13 6l6 6-6 6" />);
export const SearchIcon = ({ size = 24 }: IconProps) =>
  svg(
    size,
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>,
  );
export const SlidersIcon = ({ size = 24 }: IconProps) =>
  svg(
    size,
    <>
      <path d="M4 8h9M17 8h3M4 16h3M11 16h9" />
      <circle cx="15" cy="8" r="2" />
      <circle cx="9" cy="16" r="2" />
    </>,
  );
export const PinIcon = ({ size = 22, filled = false }: IconProps & { filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 3h6l-1 6 4 4H6l4-4-1-6Z" />
    <path d="M12 13v8" fill="none" />
  </svg>
);
export const BackIcon = ({ size = 22 }: IconProps) => svg(size, <path d="m15 5-7 7 7 7" />);
export const CloseIcon = ({ size = 20 }: IconProps) => svg(size, <path d="m6 6 12 12M18 6 6 18" />);
export const CheckIcon = ({ size = 18 }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

// ---- Search box with an X to clear it --------------------------------------

export function SearchBox(props: {
  value: string;
  onSearch: (text: string) => void;
  label: string;
  placeholder: string;
  class?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const own = useRef<HTMLInputElement>(null);
  const input = props.inputRef ?? own;
  return (
    <div class={`search-box ${props.class ?? ''}`}>
      <input
        ref={input}
        class="search-input"
        type="search"
        aria-label={props.label}
        placeholder={props.placeholder}
        value={props.value}
        enterKeyHint="search"
        autocomplete="off"
        onInput={(e) => props.onSearch(e.currentTarget.value)}
      />
      {props.value ? (
        <button
          type="button"
          class="search-clear"
          aria-label="Clear search"
          onClick={() => {
            props.onSearch('');
            input.current?.focus();
          }}
        >
          <CloseIcon />
        </button>
      ) : null}
    </div>
  );
}

// ---- Cover tile and progress ring ------------------------------------------

export function Cover({ game, size = 56 }: { game: TrackedGame; size?: 56 | 40 }) {
  const [failed, setFailed] = useState(false);
  const src = game.coverUrl ?? game.iconUrl;
  return (
    <div class={`cover cover-${size}`} aria-hidden="true">
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        initials(game.name)
      )}
    </div>
  );
}

/** The platinum trophy mark: a dark cup on a platinum disc, like the one PlayStation shows. */
export function PlatinumBadge({ size = 22, label }: { size?: number; label?: string }) {
  return (
    <span
      class="plat-badge"
      style={{ width: `${size}px`, height: `${size}px` }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
    >
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M7 3.5h10v4a5 5 0 0 1-10 0z" />
        <path d="M7 5.2H4.6v1.3A3.4 3.4 0 0 0 7.8 10M17 5.2h2.4v1.3A3.4 3.4 0 0 1 16.2 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        <path d="M10.9 12.2h2.2v3.6h-2.2z" />
        <path d="M8.2 16.4h7.6a1 1 0 0 1 1 1v2.6H7.2v-2.6a1 1 0 0 1 1-1z" />
      </svg>
    </span>
  );
}

export function Ring({ game }: { game: TrackedGame }) {
  const p = Math.max(0, Math.min(100, Math.round(game.progress ?? 0)));
  if (hasPlatinum(game)) {
    return (
      <div class="ring platinum" role="img" aria-label={`Platinum earned, ${p} percent`}>
        <PlatinumBadge size={38} />
        {p < 100 ? <span class="ring-small">{p}%</span> : null}
      </div>
    );
  }
  return (
    <div class="ring" style={{ '--p': p }} role="img" aria-label={`${p} percent`}>
      <span>{p}%</span>
    </div>
  );
}

// ---- Chips, tick box -------------------------------------------------------

export function Chip(props: { active: boolean; onClick: () => void; children: ComponentChildren; disabled?: boolean }) {
  return (
    <button
      type="button"
      class={`chip${props.active ? ' active' : ''}`}
      aria-pressed={props.active}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

export function TickBox(props: { checked: boolean; label: string; onChange?: (next: boolean) => void; locked?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      class={`tickbox${props.checked ? ' checked' : ''}${props.locked ? ' locked' : ''}`}
      aria-checked={props.checked}
      aria-label={props.label}
      aria-disabled={props.locked}
      onClick={(e) => {
        e.stopPropagation();
        if (!props.locked) props.onChange?.(!props.checked);
      }}
    >
      <span class="tickbox-box">{props.checked ? <CheckIcon /> : null}</span>
    </button>
  );
}

// ---- Sync banner -----------------------------------------------------------

export function SyncBanner({ status, syncedAt }: { status: SyncStatus; syncedAt: string | null }) {
  if (status.ok) {
    // Start the token clock the first time a good sync is seen (the token was set up shortly before).
    const renewedAt = getSetting('tokenRenewedAt');
    if (!renewedAt && syncedAt) queueMicrotask(() => setSetting('tokenRenewedAt', new Date().toISOString()));
    if (isStale(syncedAt)) {
      return (
        <div class="banner" role="alert">
          <WarningIcon />
          <div>
            <p class="banner-title">Trophy data is getting old</p>
            <p>
              Showing trophies from {formatSyncTime(syncedAt!)}. The sync normally runs twice a day, so it may have stopped. Open the{' '}
              <a href={SYNC_WORKFLOW_URL}>sync page</a> and tap <b>Run workflow</b>. If it fails there, <a href="#/renew-token">renew your PSN token</a>.
            </p>
          </div>
        </div>
      );
    }
    const days = tokenDaysOld(renewedAt);
    if (days !== null && days >= TOKEN_REMIND_DAYS) {
      return (
        <div class="banner" role="note">
          <WarningIcon />
          <div>
            <p class="banner-title">Your PSN token runs out soon</p>
            <p>
              It is about {days} days old and Sony stops it after about 2 months. <a href="#/renew-token">Renew it now</a> (2 minutes) so the sync does not
              stop.
            </p>
          </div>
        </div>
      );
    }
    return null;
  }
  const since = syncedAt ? `Showing trophies from ${formatSyncTime(syncedAt)}.` : 'No trophies synced yet.';
  if (status.error === 'missing-token' || status.error === 'token-expired') {
    const title = status.error === 'missing-token' ? 'Trophy sync is not set up yet' : 'Trophy sync stopped';
    return (
      <div class="banner" role="alert">
        <WarningIcon />
        <div>
          <p class="banner-title">{title}</p>
          <p>
            {since} <a href="#/renew-token">{status.error === 'missing-token' ? 'Add your PSN token' : 'Renew your PSN token'}</a>
          </p>
        </div>
      </div>
    );
  }
  return (
    <div class="banner" role="alert">
      <WarningIcon />
      <div>
        <p class="banner-title">The last trophy sync failed</p>
        <p>
          {since} It will try again at the next sync. <a href={SYNC_WORKFLOW_URL}>See what happened</a>
        </p>
      </div>
    </div>
  );
}

// ---- Bottom tab bar --------------------------------------------------------

export type MainTab = 'games' | 'up-next' | 'search';

export function TabBar({ current }: { current: MainTab | null }) {
  const tabs: { id: MainTab; label: string; href: string; icon: ComponentChildren }[] = [
    { id: 'games', label: 'Games', href: '#/', icon: <CupIcon /> },
    { id: 'up-next', label: 'Up next', href: '#/up-next', icon: <ArrowIcon /> },
    { id: 'search', label: 'Search', href: '#/search', icon: <SearchIcon /> },
  ];
  return (
    <nav class="tabbar" aria-label="Main">
      {tabs.map((t) => (
        <a key={t.id} href={t.href} class={`tabbar-item${current === t.id ? ' active' : ''}`} aria-current={current === t.id ? 'page' : undefined}>
          {t.icon}
          <span>{t.label}</span>
        </a>
      ))}
    </nav>
  );
}

// ---- Bottom sheet ----------------------------------------------------------

export function Sheet(props: { open: boolean; onClose: () => void; label: string; children: ComponentChildren }) {
  useEffect(() => {
    if (!props.open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, [props.open]);

  if (!props.open) return null;
  return (
    <div class="sheet-backdrop" onClick={props.onClose}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={props.label} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-handle" aria-hidden="true" />
        {props.children}
      </div>
    </div>
  );
}
