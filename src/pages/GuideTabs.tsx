import { useEffect, useState } from 'preact/hooks';
import type { GuideItem, GuideSection } from '../shared/guide-types.ts';
import { Gallery, MissableBanner, ProgressBar, VideoButton, type Photo } from '../components/guide-ui.tsx';
import { ItemCard } from '../components/ItemCard.tsx';
import { TickBox } from '../components/ui.tsx';
import { toggleItem, type GameContext } from '../lib/game-context.ts';
import {
  collectibleGroups,
  firstUnfinishedSection,
  guideProgress,
  isDone,
  isFinished,
  itemBlocks,
  itemStatus,
  openMissables,
  sectionProgress,
} from '../lib/guide-progress.ts';
import { getCurrentSection, isStepTicked, setCurrentSection, setManualTick, setStepTicked } from '../lib/store.ts';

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
          That was the last one for <b>{t.name}</b>. Tick the trophy too?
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

const FACTS: { key: keyof GameContext['guide']['overview']; label: string }[] = [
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

  const progress = sectionProgress(selected, lookup);
  const missables = openMissables(selected, lookup);
  const label = guide.sectionLabel ?? 'Chapters';
  const href = (s: GuideSection) => `#/game/${slug}/chapters/${s.id}`;

  return (
    <section aria-label={label}>
      <nav class="chapter-picker" aria-label={`Pick a ${label.toLowerCase().replace(/s$/, '')}`}>
        {guide.sections.map((s, i) => {
          const finished = isFinished(sectionProgress(s, lookup));
          const cls = s === selected ? ' selected' : finished ? ' finished' : '';
          return (
            <a key={s.id} href={href(s)} class={`chapter-chip${cls}${s.id === current ? ' current' : ''}`} aria-label={s.title} aria-current={s === selected ? 'page' : undefined}>
              {chipLabel(s, i)}
            </a>
          );
        })}
      </nav>

      <div class="chapter-head">
        <h2 class="chapter-title">{selected.title}</h2>
        <span class="hand accent nowrap">
          {progress.done} of {progress.total} done
        </span>
      </div>
      <ProgressBar done={progress.done} total={progress.total} />

      {selected.missableNote && (missables.length || !selected.items.some((i) => i.missable)) ? (
        <MissableBanner text={selected.missableNote} />
      ) : null}

      {current === selected.id ? (
        <p class="on-chapter hand">You are on this {label.toLowerCase().replace(/s$/, '')}.</p>
      ) : (
        <button type="button" class="button-outline small-button" onClick={() => setCurrentSection(slug, selected.id)}>
          I'm on this {label.toLowerCase().replace(/s$/, '')}
        </button>
      )}

      {selected.items.length ? (
        itemBlocks(selected).map((block, b) => (
          <div key={block.items[0]!.id} class={block.heading ? 'item-block' : undefined}>
            {block.heading ? (
              <div class="block-head">
                <h3 class="block-title">{block.heading}</h3>
                <span class="hand small">
                  {block.items.filter((i) => isDone(itemStatus(i, lookup))).length}/{block.items.length}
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
                  onTick={(next) => {
                    ticker.tick(item, next);
                    if (next && expanded === item.id) {
                      const nextOpen = selected.items.find((i) => i.id !== item.id && !isDone(itemStatus(i, lookup)));
                      setExpanded(nextOpen?.id ?? null);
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

      <div class="chapter-nav">
        {index > 0 ? (
          <a class="button-outline" href={href(guide.sections[index - 1]!)}>
            ‹ {chipLabel(guide.sections[index - 1]!, index - 1)}
          </a>
        ) : (
          <span />
        )}
        {index < guide.sections.length - 1 ? (
          <a class="button-outline" href={href(guide.sections[index + 1]!)}>
            Next: {guide.sections[index + 1]!.title} ›
          </a>
        ) : null}
      </div>

      {gallery.view}
      {ticker.promptView}
    </section>
  );
}

// ---- Collectibles ----------------------------------------------------------

function plural(category: string): string {
  return /s$/i.test(category) ? category : `${category}s`;
}

export function CollectiblesTab({ ctx }: { ctx: GameContext }) {
  const gallery = useGallery();
  const ticker = useItemTicker(ctx);
  const [expanded, setExpanded] = useState<string | null>(null);
  const groups = collectibleGroups(ctx.guide);

  if (!groups.length) return <p class="empty">This guide has no collectibles.</p>;

  return (
    <section aria-label="Collectibles">
      {groups.map((g) => {
        const done = g.entries.filter((e) => isDone(itemStatus(e.item, ctx.lookup))).length;
        return (
          <div key={g.category} class="collectible-group">
            <div class="chapter-head">
              <h2 class="stage-title">{plural(g.category)}</h2>
              <span class={`hand nowrap ${done === g.entries.length ? 'done' : 'accent'}`}>
                {done} of {g.entries.length}
              </span>
            </div>
            <ProgressBar done={done} total={g.entries.length} />
            <ul class="item-list">
              {g.entries.map(({ item, section }) => (
                <ItemCard
                  key={item.id}
                  ctx={ctx}
                  item={item}
                  section={section}
                  expanded={expanded === item.id}
                  onToggleExpand={() => setExpanded(expanded === item.id ? null : item.id)}
                  onTick={(next) => ticker.tick(item, next)}
                  onOpenPhotos={gallery.show}
                />
              ))}
            </ul>
          </div>
        );
      })}
      {gallery.view}
      {ticker.promptView}
    </section>
  );
}
