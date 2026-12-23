import { useEffect, useState } from 'preact/hooks';
import type { Guide } from '../shared/guide-types.ts';
import type { TrackedGame, TrophyInfo } from '../shared/psn-types.ts';
import { Chip, Sheet, TickBox } from '../components/ui.tsx';
import { loadGameTrophies, trophyVersion } from '../lib/data.ts';
import { formatDay } from '../lib/games.ts';
import { isDone, isMissable, itemsForTrophy, itemStatus, whereText } from '../lib/guide-progress.ts';
import { makeLookup } from '../lib/game-context.ts';
import { guideFor, loadGuide, useLoaded } from '../lib/guides.ts';
import { getManualTick, getSetting, manualTicksFor, setManualTick, useStore } from '../lib/store.ts';
import { filterTrophies, formatRarity, trophyState, type TrophyFilter } from '../lib/trophies.ts';


const GRADE_LABEL = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' } as const;

// Remembered while the app is open, so going back and forth keeps the filter.
const filterMemory = new Map<string, TrophyFilter>();
const revealed = new Set<string>();

function TrophyIcon({ t, size }: { t: TrophyInfo; size: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <div class={`trophy-icon grade-${t.grade}`} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      {t.iconUrl && !failed ? (
        <img src={t.iconUrl} alt="" loading="lazy" referrerpolicy="no-referrer" onError={() => setFailed(true)} />
      ) : null}
    </div>
  );
}

function TrophyMeta({ t, manual, online }: { t: TrophyInfo; manual: boolean; online: boolean }) {
  const rarity = formatRarity(t.rarity);
  const state = trophyState(t, manual);
  return (
    <p class="trophy-meta">
      <span class={`grade-tag ${t.grade}`}>{t.grade}</span>
      {rarity ? <span>{rarity} of players</span> : null}
      {state === 'synced' && t.earnedAt ? <span class="done">earned {formatDay(t.earnedAt)}</span> : null}
      {state === 'manual' ? <span class="pending">not synced yet</span> : null}
      {t.groupId !== 'default' ? <span>DLC</span> : null}
      {online ? <span class="online-tag">needs online</span> : null}
    </p>
  );
}

export function TrophiesTab({ game, openTrophyId }: { game: TrackedGame; openTrophyId?: number }) {
  useStore();
  const gameId = game.npCommunicationId;
  const [filter, setFilterState] = useState<TrophyFilter>(filterMemory.get(game.slug) ?? 'missing');
  const [openId, setOpenId] = useState<number | null>(openTrophyId ?? null);
  const guideLoad = useLoaded(guideFor(game.slug) ? game.slug : undefined, loadGuide);
  const guide = guideLoad.state === 'ready' ? guideLoad.value : null;
  useEffect(() => {
    if (openTrophyId !== undefined) setOpenId(openTrophyId);
  }, [openTrophyId]);
  const [, setRevealTick] = useState(0);

  const loaded = useLoaded(gameId, loadGameTrophies, trophyVersion());

  if (!gameId)
    return (
      <p class="empty">
        This game is not on your PSN trophy list yet. Its trophies show up here after the next sync (twice a day), once you have started it
        on your PlayStation.
      </p>
    );
  if (loaded.state === 'loading') return <p class="empty">Loading trophies...</p>;
  if (loaded.state === 'error') return <p class="empty">Could not load the trophies ({loaded.message}). Check your connection and try again.</p>;

  const file = loaded.value;
  const showSpoilers = getSetting('showSpoilers');
  const manual = manualTicksFor(gameId);
  const manualIds = new Set(manual.keys());
  const missableIds = new Set(guideFor(game.slug)?.missableTrophyIds ?? []);
  const onlineIds = new Set(guideFor(game.slug)?.onlineTrophyIds ?? []);
  const hasDlc = file.groups.length > 1;

  const setFilter = (f: TrophyFilter) => {
    filterMemory.set(game.slug, f);
    setFilterState(f);
  };
  const count = (f: TrophyFilter) => filterTrophies(file.trophies, f, manualIds, missableIds, onlineIds).length;
  const shown = filterTrophies(file.trophies, filter, manualIds, missableIds, onlineIds);

  const isHidden = (t: TrophyInfo) =>
    t.hidden && !t.earned && !manualIds.has(t.id) && !showSpoilers && !revealed.has(`${gameId}:${t.id}`);
  const reveal = (t: TrophyInfo) => {
    revealed.add(`${gameId}:${t.id}`);
    setRevealTick((n) => n + 1);
  };

  // Group headings only when the list mixes the base game and DLC.
  const groupName = new Map(file.groups.map((g) => [g.id, g.id === 'default' ? 'Base game' : g.name]));
  const groupsShown = new Set(shown.map((t) => t.groupId));
  const sections = [...groupsShown].map((id) => ({ id, name: groupName.get(id) ?? id, items: shown.filter((t) => t.groupId === id) }));

  const open = openId === null ? undefined : file.trophies.find((t) => t.id === openId);

  return (
    <section aria-label="Trophies">
      <div class="chip-row" role="group" aria-label="Filter trophies">
        <Chip active={filter === 'missing'} onClick={() => setFilter('missing')}>
          Missing {count('missing')}
        </Chip>
        <Chip active={filter === 'earned'} onClick={() => setFilter('earned')}>
          Earned {count('earned')}
        </Chip>
        <Chip active={filter === 'missable'} onClick={() => setFilter('missable')}>
          Missable {missableIds.size ? count('missable') : ''}
        </Chip>
        {onlineIds.size ? (
          <Chip active={filter === 'online'} onClick={() => setFilter('online')}>
            Online {count('online')}
          </Chip>
        ) : null}
        {hasDlc ? (
          <Chip active={filter === 'dlc'} onClick={() => setFilter('dlc')}>
            DLC {count('dlc')}
          </Chip>
        ) : null}
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
          All {file.trophies.length}
        </Chip>
      </div>

      {shown.length === 0 ? (
        <p class="empty">
          {filter === 'missing'
            ? 'Nothing missing. Every trophy is earned!'
            : filter === 'missable'
              ? guideFor(game.slug)
                ? 'The guide lists no missable trophies.'
                : 'Missable trophies are marked by the guide, and this game has no guide yet.'
              : filter === 'online'
                ? 'No trophies here need online play.'
                : filter === 'earned'
                ? 'No trophies earned yet.'
                : 'No trophies here.'}
        </p>
      ) : (
        sections.map((s) => (
          <div key={s.id}>
            {sections.length > 1 || s.id !== 'default' ? <h2 class="group-title">{s.name}</h2> : null}
            <ul class="trophy-list">
              {s.items.map((t) => {
                const state = trophyState(t, manualIds.has(t.id));
                const hidden = isHidden(t);
                return (
                  <li key={t.id} class={`trophy-row${state !== 'missing' && filter !== 'earned' ? ' ticked' : ''}`} onClick={() => setOpenId(t.id)}>
                    <TickBox
                      checked={state !== 'missing'}
                      locked={state === 'synced'}
                      label={state === 'synced' ? `${t.name}: earned` : `Mark ${hidden ? 'hidden trophy' : t.name} as earned`}
                      onChange={(next) => setManualTick(gameId, t.id, t.grade, next)}
                    />
                    <TrophyIcon t={t} size={44} />
                    <div class="trophy-body">
                      {hidden ? (
                        <button
                          type="button"
                          class="reveal"
                          onClick={(e) => {
                            e.stopPropagation();
                            reveal(t);
                          }}
                        >
                          <span class="blurred" aria-hidden="true">
                            <span class="trophy-name">{t.name}</span>
                            <span class="trophy-detail">{t.detail}</span>
                          </span>
                          <span class="reveal-label">Hidden trophy. Tap to reveal</span>
                        </button>
                      ) : (
                        <>
                          <p class="trophy-name">{t.name}</p>
                          <p class="trophy-detail">{t.detail}</p>
                        </>
                      )}
                      <TrophyMeta t={t} manual={manualIds.has(t.id)} online={onlineIds.has(t.id)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} label="Trophy details">
        {open ? (
          <TrophyDetail t={open} gameId={gameId} slug={game.slug} guide={guide} trophies={file.trophies} hidden={isHidden(open)} onReveal={() => reveal(open)} />
        ) : null}
      </Sheet>
    </section>
  );
}

function TrophyDetail(props: {
  t: TrophyInfo;
  gameId: string;
  slug: string;
  guide: Guide | null;
  trophies: TrophyInfo[];
  hidden: boolean;
  onReveal: () => void;
}) {
  const { t, gameId } = props;
  const tick = getManualTick(gameId, t.id);
  const state = trophyState(t, Boolean(tick));
  const rarity = formatRarity(t.rarity);

  return (
    <div class="trophy-detail-sheet">
      <div class="trophy-detail-head">
        <TrophyIcon t={t} size={72} />
        <div>
          <p class={`grade-tag ${t.grade}`}>{GRADE_LABEL[t.grade]}</p>
          {props.hidden ? (
            <button type="button" class="reveal big" onClick={props.onReveal}>
              <span class="blurred" aria-hidden="true">
                <span class="trophy-name">{t.name}</span>
              </span>
              <span class="reveal-label">Hidden trophy. Tap to reveal</span>
            </button>
          ) : (
            <h2 class="sheet-title">{t.name}</h2>
          )}
        </div>
      </div>

      {props.hidden ? null : <p class="sheet-text">{t.detail}</p>}

      <p class="sheet-facts">
        {rarity ? <span>{rarity} of players have it</span> : null}
        {t.progressTarget ? <span>Counts to {t.progressTarget}</span> : null}
        {t.groupId !== 'default' ? <span>DLC</span> : null}
      </p>

      {state === 'synced' ? (
        <p class="status-line done">Earned {t.earnedAt ? formatDay(t.earnedAt) : ''}. Confirmed by PlayStation.</p>
      ) : state === 'manual' ? (
        <>
          <p class="status-line pending">You ticked this {tick ? formatDay(tick.tickedAt) : ''}. It is not synced yet.</p>
          <button type="button" class="button-outline wide" onClick={() => setManualTick(gameId, t.id, t.grade, false)}>
            Remove my tick
          </button>
        </>
      ) : (
        <>
          <p class="status-line">Not earned yet.</p>
          <button type="button" class="button-done wide" onClick={() => setManualTick(gameId, t.id, t.grade, true)}>
            I just earned this
          </button>
          <p class="sheet-hint">The next sync confirms it. Until then it shows "not synced yet".</p>
        </>
      )}

      <TipBox {...props} />
    </div>
  );
}

function TipBox(props: { t: TrophyInfo; gameId: string; slug: string; guide: Guide | null; trophies: TrophyInfo[]; hidden: boolean }) {
  const { guide, t } = props;
  if (!guide) {
    return (
      <div class="tip-box">
        <p class="tip-title">How to get it</p>
        <p>{guideFor(props.slug) ? 'Loading the guide...' : 'No tip yet. Tips come with the guide for this game.'}</p>
      </div>
    );
  }
  const tip = guide.trophyTips?.find((x) => x.trophyId === t.id);
  const online = guide.onlineTrophyIds?.includes(t.id) ?? false;
  const linked = itemsForTrophy(guide, t.id);
  const lookup = makeLookup(props.slug, props.gameId, new Map(props.trophies.map((x) => [x.id, x])), guide);
  // No separate tip: show what the guide card for this trophy says.
  const card = (linked.find((l) => l.item.kind === 'trophy') ?? (linked.length === 1 ? linked[0] : undefined))?.item;
  const missable = tip?.missable || linked.some((l) => isMissable(l.item));
  const tipText =
    tip?.tip ??
    whereText(card) ??
    (t.grade === 'platinum'
      ? 'Comes on its own once you have every other trophy of the base game.'
      : linked.length
        ? 'Do these steps in the guide:'
        : 'The guide has no tip for this trophy yet.');
  const note = !tip && card?.missable ? card.missableNote : undefined;
  const doneCount = linked.filter((l) => isDone(itemStatus(l.item, lookup))).length;
  return (
    <div class="tip-box">
      <p class="tip-title">
        How to get it{missable ? <span class="warn-text"> · missable</span> : null}
        {online ? <span class="online-tag"> · needs online play</span> : null}
      </p>
      {online && guide.overview.onlineTrophies ? <p class="small">{guide.overview.onlineTrophies.replace(/\.$/, '')}.</p> : null}
      {props.hidden ? <p>Reveal the trophy to see the tip.</p> : <p>{tipText}</p>}
      {note && !props.hidden ? <p class="warn-text small">Missable: {note}</p> : null}
      {linked.length && !props.hidden ? (
        <>
          <p class="tip-linked hand">
            In the guide: {doneCount} of {linked.length} done
          </p>
          <ul class="tip-items">
            {linked.map(({ item, section }) => {
              const done = isDone(itemStatus(item, lookup));
              return (
                <li key={item.id} class={done ? 'ticked' : ''}>
                  <a href={`#/game/${props.slug}/chapters/${section.id}/${item.id}`}>
                    {done ? '✓ ' : ''}
                    {item.name}
                  </a>
                  <span class="small"> · {section.title}</span>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}
