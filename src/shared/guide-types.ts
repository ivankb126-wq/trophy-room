// Guide files: guides/<slug>/guide.json, written per game and validated by
// guides/guide.schema.json in CI. Ticks are saved by `id`, so ids never change.

export interface GuideImage {
  /** The guide site's own image URL (never copied into this repo). */
  url: string;
  /** Short label on the polaroid, for example "fence" or "the altar". */
  caption: string;
  /** Who made the picture, for example "PowerPyx". */
  credit: string;
  /** The page the picture comes from. */
  sourcePage: string;
}

export interface GuideVideo {
  /** YouTube link. */
  url: string;
  /** Where the video should start, in seconds. */
  startSeconds?: number;
  credit: string;
}

/**
 * trophy: earning a trophy (ticking it also ticks the trophy by hand).
 * step: a walkthrough step toward a trophy (done when the trophy syncs, but ticking it does not tick the trophy).
 * collectible, optional: as named.
 */
export type ItemKind = 'trophy' | 'step' | 'collectible' | 'optional';

/**
 * Warning labels on a choice, shown in the same words in every guide:
 * critical-dialogue: a dialogue line that moves a trait or relationship that matters later.
 * ending: needed for a destiny, an ending or a survival outcome.
 * missable: the other option locks a trophy out for the rest of this run.
 * irreversible: cannot be fixed without replaying an earlier part.
 * run-only: pick this only on the run it is listed in (the other run picks the opposite).
 */
export type ChoiceFlag = 'critical-dialogue' | 'ending' | 'missable' | 'irreversible' | 'run-only';

/** How sure the guides are: confirmed (two or more agree), one-source, or unverified (guides disagree or only hint). */
export type Certainty = 'confirmed' | 'one-source' | 'unverified';

/** A decision that matters: what to pick, what it changes and why. Lives on a "step" item. */
export interface ItemChoice {
  /** The option to pick, in the game's words: "Joke", "Refuse". */
  pick: string;
  /** What it changes right away: "Young: Loyal goes up". */
  effect?: string;
  /** Why it matters, especially when the payoff comes much later. */
  why?: string;
  flags?: ChoiceFlag[];
  certainty?: Certainty;
}

export interface GuideItem {
  id: string;
  kind: ItemKind;
  /** Starts a new block inside the chapter, for example "3. Fantasma: sneak into the villa". */
  heading?: string;
  /** Tip shown under the heading, for example "If anyone spots you, reload the checkpoint." */
  headingNote?: string;
  name: string;
  /** Collectible type, for example "Newspaper" or "Saints' Card". */
  category?: string;
  /** Short, concrete description of the spot. */
  where?: string;
  /** False when no source confirmed the spot; the app then says "Location not confirmed". */
  locationConfirmed?: boolean;
  images?: GuideImage[];
  video?: GuideVideo;
  missable?: boolean;
  missableNote?: string;
  /** A decision: the option to pick, what it changes, why it matters. */
  choice?: ItemChoice;
  /** Trophies this item counts toward. */
  trophyIds?: number[];
}

export interface GuideSection {
  id: string;
  /** For example "Chapter 3: Pizzu". */
  title: string;
  /** Label on the chapter picker chip, for example "3" or "P". */
  short?: string;
  /** Not a story chapter (open world, DLC): do it any time; ticking here never moves the current chapter. */
  anyTime?: boolean;
  /** Warning shown at the top of the chapter. */
  missableNote?: string;
  /** The run (playthrough) this chapter belongs to, when the guide has runs. */
  run?: string;
  items: GuideItem[];
}

/**
 * One playthrough, for games whose trophies need opposite choices.
 * The run picker sits above the chapter pills; each run lists its own chapters.
 */
export interface GuideRun {
  id: string;
  /** "Run 1: Best ending". */
  title: string;
  /** Label on the run picker: "Run 1". */
  short: string;
  /** What this run is for and what it gets, shown above its chapters. */
  goal: string;
}

/** One step in a choice chain. */
export interface ChainStep {
  /** "Episode 2, O Death". */
  when: string;
  /** "Joke with Mitchell: Loyal goes up". */
  text: string;
  /** must: required; helps: one of several pushes toward it; optional: no trophy effect; unverified: guides disagree. */
  role: 'must' | 'helps' | 'optional' | 'unverified';
  /** The walkthrough item for this step, so the map links to where it happens. */
  itemId?: string;
}

/**
 * How early decisions lead to a later destiny, ending or trophy:
 * decision, then trait, then a later check, then the result. Shown before the walkthrough.
 */
export interface ChoiceChain {
  id: string;
  /** "Young: the Hero destiny". */
  title: string;
  /** The run that needs this chain. */
  run?: string;
  steps: ChainStep[];
  /** What the right path gives: "Home Free". */
  result: string;
  /** What the wrong path costs, and when you can still fix it. */
  wrong: string;
}

/** Trophies that cannot come in the same run, and how the guide splits them. */
export interface TrophyConflict {
  title: string;
  text: string;
}

export interface ChoiceMap {
  /** Short explanation of the game's choice system (traits, destinies, when they lock). */
  intro?: string;
  conflicts?: TrophyConflict[];
  chains: ChoiceChain[];
}

export interface RoadmapStep {
  id: string;
  text: string;
}

export interface RoadmapStage {
  id: string;
  title: string;
  steps: RoadmapStep[];
}

export interface TrophyTip {
  trophyId: number;
  tip: string;
  missable?: boolean;
  /** Items that complete this trophy. */
  itemIds?: string[];
  /** The guide does not list every item this trophy needs, so the app never asks "tick the trophy?" for it. */
  incompleteList?: boolean;
}

export interface GuideSource {
  title: string;
  url: string;
  kind?: 'guide' | 'video' | 'other';
}

/** Rough difficulty (out of 10) and hours to the platinum, from a trophy guide. */
export interface PlatinumEstimate {
  difficulty?: number;
  hoursMin?: number;
  hoursMax?: number;
  source: string;
}

export interface GuideOverview {
  difficulty?: string;
  time?: string;
  playthroughs?: string;
  onlineTrophies?: string;
  missableTrophies?: string;
  glitchyTrophies?: string;
  difficultyTrophies?: string;
  notes?: string;
  platinumEstimate?: PlatinumEstimate;
}

export interface Guide {
  $schema?: string;
  schemaVersion: 1;
  title: string;
  /** Left out only while the game is not pinned in config/games.json yet (not started on PSN). */
  npCommunicationId?: string;
  platform: string;
  /** Name of the Chapters tab: "Chapters", "Missions", "Areas" or "Levels". */
  sectionLabel?: string;
  overview: GuideOverview;
  /** One video with every collectible, with chapter timestamps. */
  playlist?: GuideVideo;
  roadmap: RoadmapStage[];
  /** Playthroughs, for games that need more than one run. Every section then names its run. */
  runs?: GuideRun[];
  /** Choice dependency map, for games where choices and dialogue decide trophies. */
  choiceMap?: ChoiceMap;
  sections: GuideSection[];
  /** Trophies that need online play (multiplayer, online co-op, a game server). */
  onlineTrophyIds?: number[];
  /** The whole game needs a second player (couch or online co-op). */
  coopOnly?: boolean;
  trophyTips?: TrophyTip[];
  sources: GuideSource[];
}

/** One line per guide in data/guides/index.json, loaded at start-up. */
export interface GuideIndexEntry {
  slug: string;
  title: string;
  npCommunicationId?: string;
  sectionLabel: string;
  missableItemCount: number;
  missableTrophyIds: number[];
  /** Trophies that need online play. */
  onlineTrophyIds: number[];
  /** The whole game needs a second player. */
  coopOnly: boolean;
  platinumEstimate?: PlatinumEstimate;
  itemCount: number;
}

export interface GuideIndexFile {
  schemaVersion: 1;
  guides: GuideIndexEntry[];
}
