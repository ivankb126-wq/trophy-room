import type { GuideItem, GuideSection } from '../shared/guide-types.ts';
import type { GameContext } from '../lib/game-context.ts';
import { itemStatus, isDone } from '../lib/guide-progress.ts';
import { screenshotsFor } from '../lib/store.ts';
import { AddScreenshotButton, photosFor, Polaroids, VideoButton, type Photo } from './guide-ui.tsx';
import { TickBox, WarningIcon } from './ui.tsx';
import { CERTAINTY_TEXT, FlagChips } from './ChoiceMap.tsx';

export function itemTag(item: GuideItem): { text: string; cls: string } {
  if (item.kind === 'trophy') return { text: 'trophy', cls: 'tag-trophy' };
  if (item.kind === 'optional') return { text: 'optional', cls: 'tag-optional' };
  if (item.kind === 'step') return item.choice ? { text: 'choice', cls: 'tag-choice' } : { text: 'step', cls: 'tag-optional' };
  return { text: (item.category ?? 'collectible').toLowerCase(), cls: 'tag-collectible' };
}

export function ItemCard(props: {
  ctx: GameContext;
  item: GuideItem;
  expanded: boolean;
  onToggleExpand: () => void;
  onTick: (next: boolean) => void;
  onOpenPhotos: (photos: Photo[], index: number) => void;
  /** Shown on the Collectibles tab, linking back to the chapter. */
  section?: GuideSection;
}) {
  const { ctx, item } = props;
  const status = itemStatus(item, ctx.lookup);
  const done = isDone(status);
  const photos = photosFor(item.images, screenshotsFor(ctx.slug, item.id));
  const tag = status === 'synced' ? { text: 'synced', cls: 'tag-synced' } : itemTag(item);
  const unconfirmed = item.locationConfirmed === false;

  return (
    <li id={`item-${item.id}`} class={`item-row${done ? ' ticked' : ''}${props.expanded ? ' expanded' : ''}`}>
      <div class="item-head" onClick={props.onToggleExpand}>
        <TickBox
          checked={done}
          locked={status === 'synced'}
          label={status === 'synced' ? `${item.name}: earned` : `Tick ${item.name}`}
          onChange={props.onTick}
        />
        <div class="item-title">
          <p class="item-name">{item.name}</p>
          {props.section ? (
            <a class="item-chapter" href={`#/game/${ctx.slug}/chapters/${props.section.id}/${item.id}`} onClick={(e) => e.stopPropagation()}>
              {props.section.title}
            </a>
          ) : null}
          {item.choice && !done ? (
            <p class="item-pick">
              Pick: <b>{item.choice.pick}</b>
            </p>
          ) : null}
          {item.choice && !done ? <FlagChips flags={item.choice.flags} /> : null}
          {!props.expanded && item.missable && !done ? <p class="item-missable-tag">missable</p> : null}
        </div>
        <span class={`item-tag ${tag.cls}`}>{!props.expanded && photos.length && !done ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'}` : tag.text}</span>
      </div>

      {props.expanded ? (
        <div class="item-body">
          {item.where ? (
            <p class={`item-where${unconfirmed ? ' unconfirmed' : ''}`}>{unconfirmed && !/not confirmed/i.test(item.where) ? `Location not confirmed. ${item.where}` : item.where}</p>
          ) : unconfirmed ? (
            <p class="item-where unconfirmed">Location not confirmed.</p>
          ) : null}
          {item.choice && (item.choice.effect || item.choice.why || item.choice.certainty) ? (
            <div class="choice-box">
              {item.choice.effect ? (
                <p>
                  <b>Changes:</b> {item.choice.effect}
                </p>
              ) : null}
              {item.choice.why ? (
                <p>
                  <b>Why it matters:</b> {item.choice.why}
                </p>
              ) : null}
              {item.choice.certainty ? <p class={`certainty certainty-${item.choice.certainty}`}>{CERTAINTY_TEXT[item.choice.certainty]}</p> : null}
            </div>
          ) : null}
          {item.missable && item.missableNote ? (
            <p class="item-missable">
              <WarningIcon size={18} />
              <span>
                <b class="hand">Missable!</b> {item.missableNote}
              </span>
            </p>
          ) : null}
          <Polaroids photos={photos} onOpen={(i) => props.onOpenPhotos(photos, i)} />
          <div class="item-actions">
            {item.video ? <VideoButton video={item.video} /> : null}
            <AddScreenshotButton slug={ctx.slug} itemId={item.id} />
          </div>
        </div>
      ) : null}
    </li>
  );
}
