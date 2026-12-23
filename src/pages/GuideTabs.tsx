import { useEffect, useRef, useState } from 'preact/hooks';
import type { GuideItem, GuideSection } from '../shared/guide-types.ts';
import { FindVideoButton, Gallery, MissableBanner, ProgressBar, VideoButton, youtubeSearchUrl, type Photo } from '../components/guide-ui.tsx';
import { ItemCard } from '../components/ItemCard.tsx';
import { TickBox } from '../components/ui.tsx';
import { toggleItem, type GameContext } from '../lib/game-context.ts';
import {
  collectibleGroups,
  firstUnfinishedSection,
  guideProgress,
  isDone,
  isFinished,
  isMissable,
  itemBlocks,
  itemStatus,
  openMissables,
  runOf,
  sectionName,
  sectionProgress,
  sectionsInRun,
} from '../lib/guide-progress.ts';
import { ChoiceMapView } from '../components/ChoiceMap.tsx';
import { formatEstimate } from '../lib/games.ts';
import { getCurrentSection, getSetting, isStepTicked, setCurrentSection, setManualTick, setSetting, setStepTicked } from '../lib/store.ts';

// ---- Shared: picture gallery and "last one of the set" prompt --------------

function useGallery() {
  const [open, setOpen] = useState<{ photos: Photo[]; index: number } | null>(null);
  const view = open ? <Gallery photos={open.photos} start={open.index} onClose={() => setOpen(null)} /> : null;
  return { view, show: (photos: Photo[], index: number) => setOpen({ photos, index }) };
}

function useCompletePrompt(ctx: GameContext) {
  const [trophyIds, setTrophyIds] = useState<number[]>([]);
  const t = trophyIds.length ? ctx.trophyById.get(trophyIds[0]!) : undefined;
  const gameId = ctx.game.npCommunicationId;
  const view =
    t && gameId ? (
      <div class="toast" role="status">
        <p>
          You now have everything for <b>{t.name}</b>. Tick the trophy too?
        </p>
        <div class="toast-buttons">
          <button
            type="button"
            class="button-done"
            onClick={() => {
              setManualTick(gameId, t.id, t.grade, true);
              setTrophyIds(trophyIds.slice(1));
            }}
          >
            Tick trophy
          </button>
          <button type="button" class="button-outline" onClick={() => setTrophyIds(trophyIds.slice(1))}>
            Not now
          </button>
        </div>
      </div>
    ) : null;
  return { view, offer: (ids: number[]) => ids.length && setTrophyIds(ids) };
}

function useItemTicker(ctx: GameContext) {
  const prompt = useCompletePrompt(ctx);
  const tick = (item: GuideItem, next: boolean) => prompt.offer(toggleItem(ctx, item, next));
  return { tick, promptView: prompt.view };
}

// ---- Roadmap ---------------------------------------------------------------

const FACTS: { key: Exclude<keyof GameContext['guide']['overview'], 'platinumEstimate'>; label: string }[] = [
  { key: 'difficulty', label: 'Difficulty' },
  { key: 'time', label: 'Time' },
  { key: 'playthroughs', label: 'Playthroughs' },
  { key: 'missableTrophies', label: 'Missable trophies' },
  { key: 'onlineTrophies', label: 'Online trophies' },
  { key: 'glitchyTrophies', label: 'Glitchy trophies' },
  { key: 'difficultyTrophies', label: 'Difficulty trophies' },
];

export function RoadmapTab({ ctx }: { ctx: GameContext }) {
  const { guide, slug } = ctx;
  const overall = guideProgress(guide, ctx.lookup);
  const o = guide.overview;

  return (
    <section aria-label="Roadmap">
      <div class="overview-card">
        <h2 class="card-title">Overview</h2>
        <dl class="facts">
          {o.platinumEstimate && formatEstimate(o.platinumEstimate) ? (
            <div>
              <dt>Platinum</dt>
              <dd>
                {formatEstimate(o.platinumEstimate)} (rough estimate from{' '}
                <a href={o.platinumEstimate.source} target="_blank" rel="noreferrer">
                  this guide
                </a>
                )
              </dd>
            </div>
          ) : null}
          {FACTS.filter((f) => o[f.key]).map((f) => (
            <div key={f.key}>
              <dt>{f.label}</dt>
              <dd>{o[f.key]}</dd>
            </div>
          ))}
        </dl>
        {o.notes ? <p class="overview-notes">{o.notes}</p> : null}
        <p class="overview-progress hand">
          Guide: {overall.done} of {overall.total} done
        </p>
        <ProgressBar done={overall.done} total={overall.total} />
        {guide.playlist ? (
          <div class="item-actions">
            <VideoButton video={guide.playlist} label="All collectibles video" />
          </div>
        ) : null}
      </div>

      <ChoiceMapView guide={guide} slug={slug} />

      {guide.roadmap.map((stage) => {
        const done = stage.steps.filter((s) => isStepTicked(slug, s.id)).length;
        return (
          <div key={stage.id} class="stage">
            <div class="stage-head">
              <h2 class="stage-title">{stage.title}</h2>
              <span class={`hand ${done === stage.steps.length ? 'done' : 'accent'}`}>
                {done} of {stage.steps.length}
              </span>
            </div>
            <ul class="step-list">
              {stage.steps.map((step) => {
                const ticked = isStepTicked(slug, step.id);
                return (
                  <li key={step.id} class={`step-row${ticked ? ' ticked' : ''}`} onClick={() => setStepTicked(slug, step.id, !ticked)}>
                    <TickBox checked={ticked} label={step.text} onChange={(v) => setStepTicked(slug, step.id, v)} />
                    <p>{step.text}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      <div class="sources">
        <h2 class="card-title">Sources and credits</h2>
        <ul>
          {guide.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
              {s.kind === 'video' ? ' (video)' : ''}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---- Chapters --------------------------------------------------------------

/** Guides with more parts than this also get a list with the full names. */
const JUMP_FROM = 8;

function chipLabel(section: GuideSection, i: number): string {
  return section.short ?? String(i + 1);
}

export function ChaptersTab({ ctx, sectionId, itemId }: { ctx: GameContext; sectionId?: string; itemId?: string }) {
  const { guide, slug, lookup } = ctx;
  const gallery = useGallery();
  const ticker = useItemTicker(ctx);

  const current = getCurrentSection(slug);
  const selected =
    guide.sections.find((s) => s.id === sectionId) ??
    guide.sections.find((s) => s.id === current) ??
    firstUnfinishedSection(guide, lookup);
  const index = guide.sections.indexOf(selected);
  const run = runOf(guide, selected);
  const runSections = sectionsInRun(guide, run?.id);

  // One item open at a time: the one from the link, else the first open item.
  const firstOpen = selected.items.find((i) => !isDone(itemStatus(i, lookup)));
  const [expanded, setExpanded] = useState<string | null>(itemId ?? firstOpen?.id ?? null);
  // Re-pick when the trophy data arrives, so an already earned trophy is not the one opened.
  const trophiesReady = ctx.trophies !== null;
  useEffect(() => {
    setExpanded(itemId ?? selected.items.find((i) => !isDone(itemStatus(i, lookup)))?.id ?? null);
  }, [selected.id, itemId, trophiesReady]);
  useEffect(() => {
    if (itemId) document.getElementById(`item-${itemId}`)?.scrollIntoView({ block: 'center' });
  }, [itemId]);

  // Keep the selected chapter chip in view (long chip rows run off the screen).
  const picker = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = picker.current;
    const chip = nav?.querySelector<HTMLElement>('.chapter-chip.selected');
    if (nav && chip) nav.scrollLeft = chip.offsetLeft - (nav.clientWidth - chip.clientWidth) / 2;
  }, [selected.id]);

  const hideDone = getSetting('hideDone');
  const progress = sectionProgress(selected, lookup);
  const missables = openMissables(selected, lookup);
  const label = guide.sectionLabel ?? 'Chapters';
  const one = label.toLowerCase().replace(/s$/, '');
  const href = (s: GuideSection) => `#/game/${slug}/chapters/${s.id}`;
  // Where a run tab leads: the chapter you are on in that run, else its first unfinished one.
  const runEntry = (runId: string) => {
    const list = sectionsInRun(guide, runId);
    return list.find((s) => s.id === current) ?? list.find((s) => !isFinished(sectionProgress(s, lookup))) ?? list[0]!;
  };
  const next = guide.sections[index + 1];
  const prev = guide.sections[index - 1];
  const navName = (s: GuideSection, i: number) => (runOf(guide, s) !== run ? sectionName(guide, s) : chipLabel(s, i));
  const nextMissables = next ? openMissables(next, lookup) : [];
  // Collectible types still open here, so the video search looks only for what is left.
  const openTypes = [
    ...new Set(selected.items.filter((i) => i.kind === 'collectible' && i.category && !isDone(itemStatus(i, lookup))).map((i) => i.category!)),
  ];
  const jumpOption = (s: GuideSection, i: number) => (
    <option key={s.id} value={s.id}>
      {isFinished(sectionProgress(s, lookup)) ? '✓ ' : ''}
      {chipLabel(s, i)}: {s.title}
    </option>
  );
  const shown = (item: GuideItem) => !hideDone || expanded === item.id || !isDone(itemStatus(item, lookup));

  return (
    <section aria-label={label}>
      {guide.runs && run ? (
        <>
          <nav class="run-picker" aria-label="Pick a run">
            {guide.runs.map((r) => (
              <a key={r.id} href={href(runEntry(r.id))} class={`run-tab${r === run ? ' selected' : ''}`} aria-current={r === run ? 'page' : undefined}>
                {r.short}
              </a>
            ))}
          </nav>
          <details key={run.id} class="run-goal">
            <summary>
              <b>{run.title}.</b>
            </summary>
            <p>{run.goal}</p>
          </details>
        </>
      ) : null}

      <nav ref={picker} class="chapter-picker" aria-label={`Pick a ${one}`}>
        {runSections.map((s, i) => {
          const finished = isFinished(sectionProgress(s, lookup));
          const cls = s === selected ? ' selected' : finished ? ' finished' : '';
          return (
            <a key={s.id} href={href(s)} class={`chapter-chip${cls}${s.id === current ? ' current' : ''}`} aria-label={s.title} aria-current={s === selected ? 'page' : undefined}>
              {chipLabel(s, i)}
            </a>
          );
        })}
      </nav>

      {guide.sections.length > JUMP_FROM ? (
        <label class="on-chapter-select jump-select">
          <span>Go to</span>
          <select value={selected.id} onChange={(e) => (location.hash = `#/game/${slug}/chapters/${e.currentTarget.value}`)}>
            {guide.runs
              ? guide.runs.map((r) => (
                  <optgroup key={r.id} label={r.title}>
                    {sectionsInRun(guide, r.id).map(jumpOption)}
                  </optgroup>
                ))
              : guide.sections.map(jumpOption)}
          </select>
        </label>
      ) : null}

      <div class="chapter-head">
        <h2 class="chapter-title">{selected.title}</h2>
        <span class="hand accent nowrap">
          {progress.done} of {progress.total} done
        </span>
      </div>
      <ProgressBar done={progress.done} total={progress.total} />
      {selected.missableNote && (missables.length || !selected.items.some(isMissable)) ? (
        <MissableBanner text={selected.missableNote} />
      ) : null}

      {missables.length ? (
        <p class="warn-text small-warn">
          {missables.length === 1 ? '1 missable is' : `${missables.length} missables are`} still open in this {one}.
        </p>
      ) : null}

      {openTypes.length && !selected.anyTime ? (
        <div class="find-video-row">
          <FindVideoButton
            url={youtubeSearchUrl(guide.title, selected.title, openTypes.length <= 2 ? openTypes.map(plural).join(' ') : 'all collectibles')}
            label={openTypes.length <= 2 ? `Find a video: ${openTypes.map(plural).join(' and ')} here` : `Find a video: this ${one}'s collectibles`}
          />
        </div>
      ) : null}

      <div class="chapter-tools">
        {selected.anyTime ? (
          <p class="on-chapter small">Do these any time. Ticks here keep your story {one}.</p>
        ) : current === selected.id ? (
          <p class="on-chapter hand">You are on this {one}.</p>
        ) : (
          <button type="button" class="button-outline small-button" onClick={() => setCurrentSection(slug, selected.id)}>
            I'm on this {one}
          </button>
        )}
        <label class="hide-done">
          <input type="checkbox" checked={hideDone} onChange={(e) => setSetting('hideDone', e.currentTarget.checked)} />
          Hide done
        </label>
      </div>

      {selected.items.length && hideDone && !selected.items.some(shown) ? (
        <p class="empty">Everything in this {one} is done.</p>
      ) : selected.items.length ? (
        itemBlocks(selected)
          .map((block) => ({ ...block, all: block.items, items: block.items.filter(shown) }))
          .filter((block) => block.items.length)
          .map((block, b) => (
          <div key={block.items[0]!.id} class={block.heading ? 'item-block' : undefined}>
            {block.heading ? (
              <div class="block-head">
                <h3 class="block-title">{block.heading}</h3>
                <span class="hand small">
                  {block.all.filter((i) => isDone(itemStatus(i, lookup))).length}/{block.all.length}
                </span>
              </div>
            ) : b > 0 ? (
              <div class="block-gap" />
            ) : null}
            {block.note ? <p class="block-note">{block.note}</p> : null}
            <ul class="item-list">
              {block.items.map((item) => (
                <ItemCard
                  key={item.id}
                  ctx={ctx}
                  item={item}
                  expanded={expanded === item.id}
                  onToggleExpand={() => setExpanded(expanded === item.id ? null : item.id)}
                  onTick={(ticked) => {
                    ticker.tick(item, ticked);
                    if (!ticked) return;
                    // Ticking something here means this is the chapter he is on.
                    // Only move forward: a late find in an earlier chapter does not move him back.
                    const currentIndex = guide.sections.findIndex((s) => s.id === current);
                    if (index > currentIndex && !selected.anyTime) setCurrentSection(slug, selected.id);
                    if (expanded === item.id) {
                      // Open the next unfinished item below, else the first one left above.
                      const at = selected.items.indexOf(item);
                      const open = (i: GuideItem) => i.id !== item.id && !isDone(itemStatus(i, lookup));
                      const nextOpen = selected.items.slice(at + 1).find(open) ?? selected.items.slice(0, at).find(open);
                      setExpanded(nextOpen?.id ?? null);
                      if (nextOpen) {
                        setTimeout(() => document.getElementById(`item-${nextOpen.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
                      }
                    }
                  }}
                  onOpenPhotos={gallery.show}
                />
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p class="empty">Nothing to collect here.</p>
      )}

      {next && (missables.length || nextMissables.length) ? (
        <div class="before-next">
          {missables.length ? (
            <p class="warn-text">
              Before you move on: {missables.length === 1 ? '1 missable is' : `${missables.length} missables are`} still open here (
              {missables.map((m) => m.name).join(', ')}).
            </p>
          ) : null}
          {nextMissables.length ? (
            <p class="small">
              {sectionName(guide, next)} has {nextMissables.length === 1 ? '1 missable' : `${nextMissables.length} missables`}.
            </p>
          ) : null}
        </div>
      ) : null}

      <div class="chapter-nav">
        {prev ? (
          <a class="button-outline" href={href(prev)}>
            ‹ {navName(prev, runSections.indexOf(prev))}
          </a>
        ) : (
          <span />
        )}
        {next ? (
          <a
            class="button-outline"
            href={href(next)}
            onClick={(e) => {
              // Go there ourselves. Saving the new chapter redraws this link at once, and the
              // browser would then follow the redrawn link, one chapter too far.
              e.preventDefault();
              if (missables.length) {
                const names = missables.map((m) => `- ${m.name}`).join('\n');
                if (!confirm(`${missables.length === 1 ? 'This missable is' : 'These missables are'} still open in ${selected.title}:\n\n${names}\n\nGo to the next ${one} anyway?`)) return;
              }
              location.hash = href(next);
              // Moving on means he is on the next chapter now.
              if (!next.anyTime && (!current || current === selected.id)) setCurrentSection(slug, next.id);
            }}
          >
            Next: {runOf(guide, next) !== run ? sectionName(guide, next) : next.title} ›
          </a>
        ) : null}
      </div>

      {gallery.view}
      {ticker.promptView}
    </section>
  );
}

// ---- Collectibles ----------------------------------------------------------

/** "Cult Stash" -> "Cult Stashes", "Mystery" -> "Mysteries", "Key Data" stays. */
export function plural(category: string): string {
  if (/(s|data)$/i.test(category)) return category;
  if (/(sh|ch|x|z)$/i.test(category)) return `${category}es`;
  if (/[^aeiou]y$/i.test(category)) return `${category.slice(0, -1)}ies`;
  return `${category}s`;
}

const groupId = (category: string) => `type-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export function CollectiblesTab({ ctx }: { ctx: GameContext }) {
  const gallery = useGallery();
  const ticker = useItemTicker(ctx);
  const [expanded, setExpanded] = useState<string | null>(null);
  const groups = collectibleGroups(ctx.guide);
  const hideDone = getSetting('hideDone');
  const isOpen = (item: GuideItem) => !isDone(itemStatus(item, ctx.lookup));

  if (!groups.length) return <p class="empty">This guide has no collectibles.</p>;

  return (
    <section aria-label="Collectibles">
      <div class="chapter-tools collectibles-tools">
        <span />
        <label class="hide-done">
          <input type="checkbox" checked={hideDone} onChange={(e) => setSetting('hideDone', e.currentTarget.checked)} />
          Hide done
        </label>
      </div>
      {groups.length > 1 ? (
        <nav class="chip-row jump-row" aria-label="Go to a type">
          {groups.map((g) => (
            <button key={g.category} type="button" class="chip" onClick={() => document.getElementById(groupId(g.category))?.scrollIntoView({ block: 'start' })}>
              {plural(g.category)} {g.entries.filter((e) => !isOpen(e.item)).length}/{g.entries.length}
            </button>
          ))}
        </nav>
      ) : null}
      {groups.map((g) => {
        const done = g.entries.filter((e) => !isOpen(e.item)).length;
        const shown = g.entries.filter((e) => !hideDone || expanded === e.item.id || isOpen(e.item));
        return (
          <div key={g.category} id={groupId(g.category)} class="collectible-group">
            <div class="chapter-head">
              <h2 class="stage-title">{plural(g.category)}</h2>
              <span class={`hand nowrap ${done === g.entries.length ? 'done' : 'accent'}`}>
                {done} of {g.entries.length}
              </span>
            </div>
            <ProgressBar done={done} total={g.entries.length} />
            {done < g.entries.length ? (
              <div class="find-video-row">
                <FindVideoButton url={youtubeSearchUrl(ctx.guide.title, 'all', plural(g.category), 'locations')} label={`Find a video: all ${plural(g.category)}`} />
              </div>
            ) : null}
            {shown.length ? (
              <ul class="item-list">
                {shown.map(({ item, section }) => (
                  <ItemCard
                    key={item.id}
                    ctx={ctx}
                    item={item}
                    section={section}
                    expanded={expanded === item.id}
                    onToggleExpand={() => setExpanded(expanded === item.id ? null : item.id)}
                    onTick={(next) => {
                      ticker.tick(item, next);
                      if (!next || expanded !== item.id) return;
                      // Open the next one of this type still to find, like on the chapter screen.
                      const at = g.entries.findIndex((e) => e.item.id === item.id);
                      const open = (e: (typeof g.entries)[number]) => e.item.id !== item.id && isOpen(e.item);
                      const nextOpen = g.entries.slice(at + 1).find(open) ?? g.entries.slice(0, at).find(open);
                      setExpanded(nextOpen?.item.id ?? null);
                      if (nextOpen) {
                        setTimeout(() => document.getElementById(`item-${nextOpen.item.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
                      }
                    }}
                    onOpenPhotos={gallery.show}
                  />
                ))}
              </ul>
            ) : (
              <p class="hand done small all-found">All {g.entries.length} found.</p>
            )}
          </div>
        );
      })}
      {gallery.view}
      {ticker.promptView}
    </section>
  );
}
