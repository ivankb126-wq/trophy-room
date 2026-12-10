import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ajv } from 'ajv';
import type { Guide, GuideIndexEntry } from '../../src/shared/guide-types.ts';

const schemaPath = fileURLToPath(new URL('../../guides/guide.schema.json', import.meta.url));
const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as object;
const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema);

export interface GuideContext {
  slug: string;
  /** npCommunicationId pinned for this slug in config/games.json. */
  pinnedId?: string;
  /** Trophy ids from the synced trophy list, when available. */
  trophyIds?: Set<number>;
}

export interface GuideReport {
  errors: string[];
  warnings: string[];
}

/** Checks one guide: schema, unique ids, links between tips and items, trophy ids. */
export function validateGuide(data: unknown, ctx: GuideContext): GuideReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!validateSchema(data)) {
    for (const e of validateSchema.errors ?? []) {
      errors.push(`schema: ${e.instancePath || '(top)'} ${e.message ?? ''}`.trim());
    }
    return { errors, warnings };
  }
  const guide = data as unknown as Guide;

  if (ctx.pinnedId === undefined) {
    errors.push(`"${ctx.slug}" is not a game in config/games.json (the folder name must be the game's slug).`);
  } else if (!guide.npCommunicationId) {
    if (ctx.pinnedId) errors.push(`npCommunicationId is missing; config/games.json pins ${ctx.pinnedId}.`);
    else warnings.push(`"${ctx.slug}" is not pinned in config/games.json yet. Add the id from the sync's "pin:" line to both files once the game is on PSN.`);
  } else if (ctx.pinnedId !== guide.npCommunicationId) {
    errors.push(`npCommunicationId ${guide.npCommunicationId} does not match ${ctx.pinnedId} in config/games.json.`);
  }

  // Ids must be unique, because ticks are saved by id.
  const seen = new Map<string, string>();
  const claim = (id: string, where: string) => {
    const before = seen.get(id);
    if (before) errors.push(`id "${id}" is used twice (${before} and ${where}).`);
    else seen.set(id, where);
  };
  for (const stage of guide.roadmap) {
    claim(stage.id, `roadmap stage "${stage.title}"`);
    for (const step of stage.steps) claim(step.id, `roadmap step in "${stage.title}"`);
  }
  const itemIds = new Set<string>();
  for (const section of guide.sections) {
    claim(section.id, `section "${section.title}"`);
    for (const item of section.items) {
      claim(item.id, `item "${item.name}"`);
      itemIds.add(item.id);
      if (item.missable && !item.missableNote) warnings.push(`item "${item.id}" is missable but has no missableNote.`);
      if (item.locationConfirmed !== false && item.kind === 'collectible' && !item.where) {
        warnings.push(`collectible "${item.id}" has no "where" text.`);
      }
    }
  }

  const referenced: { id: number; where: string }[] = [];
  for (const section of guide.sections) {
    for (const item of section.items) for (const t of item.trophyIds ?? []) referenced.push({ id: t, where: `item "${item.id}"` });
  }
  const tipIds = new Set<number>();
  for (const tip of guide.trophyTips ?? []) {
    if (tipIds.has(tip.trophyId)) errors.push(`trophy ${tip.trophyId} has two tips.`);
    tipIds.add(tip.trophyId);
    referenced.push({ id: tip.trophyId, where: 'trophyTips' });
    for (const id of tip.itemIds ?? []) {
      if (!itemIds.has(id)) errors.push(`trophy tip ${tip.trophyId} links to item "${id}", which does not exist.`);
    }
  }

  for (const t of guide.onlineTrophyIds ?? []) referenced.push({ id: t, where: 'onlineTrophyIds' });

  if (ctx.trophyIds) {
    for (const r of referenced) {
      if (!ctx.trophyIds.has(r.id)) errors.push(`trophy id ${r.id} (${r.where}) is not in the synced trophy list.`);
    }
  }

  return { errors, warnings };
}

/** Summary line for data/guides/index.json. */
export function indexEntry(slug: string, guide: Guide): GuideIndexEntry {
  const items = guide.sections.flatMap((s) => s.items);
  const missableTrophyIds = new Set<number>();
  for (const item of items) if (item.missable) for (const t of item.trophyIds ?? []) missableTrophyIds.add(t);
  for (const tip of guide.trophyTips ?? []) if (tip.missable) missableTrophyIds.add(tip.trophyId);
  return {
    slug,
    title: guide.title,
    ...(guide.npCommunicationId ? { npCommunicationId: guide.npCommunicationId } : {}),
    sectionLabel: guide.sectionLabel ?? 'Chapters',
    missableItemCount: items.filter((i) => i.missable).length,
    missableTrophyIds: [...missableTrophyIds].sort((a, b) => a - b),
    onlineTrophyIds: [...(guide.onlineTrophyIds ?? [])].sort((a, b) => a - b),
    coopOnly: guide.coopOnly ?? false,
    ...(guide.overview.platinumEstimate ? { platinumEstimate: guide.overview.platinumEstimate } : {}),
    itemCount: items.length,
  };
}
