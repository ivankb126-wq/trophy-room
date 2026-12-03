// Data files written by the sync script (scripts/sync) and read by the app.
// They live at data/psn/ in the deployed site and are never committed to git.

export type Grade = 'platinum' | 'gold' | 'silver' | 'bronze';

export interface GradeCounts {
  platinum: number;
  gold: number;
  silver: number;
  bronze: number;
}

/** Why the last sync attempt did or did not work. */
export type SyncErrorKind =
  /** No PSN_NPSSO secret is set yet. */
  | 'missing-token'
  /** Sony rejected the token: it has expired and must be renewed. */
  | 'token-expired'
  /** Anything else (Sony down, network problem, bug). */
  | 'sync-failed';

export interface SyncStatus {
  ok: boolean;
  /** When the last attempt ran (ISO 8601). */
  attemptedAt: string;
  error?: SyncErrorKind;
  /** Short technical message, for the Settings screen. Never contains the token. */
  message?: string;
}

/** How a tracked game was linked to a PSN trophy list. */
export type MatchKind =
  /** npCommunicationId is written in config/games.json. */
  | 'pinned'
  /** Found by name (and platform, if given) on Ivan's trophy list. */
  | 'name'
  /** Several lists matched; the one with the most earned trophies was picked. */
  | 'ambiguous'
  /** Not on Ivan's trophy list yet (or the name did not match). */
  | 'not-found';

export interface TrackedGame {
  /** Stable id from config/games.json, also the guide folder name. */
  slug: string;
  /** Display name from config/games.json. */
  name: string;
  match: MatchKind;
  /** Other trophy lists that looked similar (only for 'ambiguous' and 'not-found'). */
  candidates?: { npCommunicationId: string; name: string; platform: string }[];
  npCommunicationId?: string;
  /** Name of the trophy list on PSN. */
  psnName?: string;
  platform?: string;
  /** Square-ish trophy list icon (PS5) or wide banner (PS4). */
  iconUrl?: string;
  /** Game cover art from the PSN game list, when available. */
  coverUrl?: string;
  defined?: GradeCounts;
  earned?: GradeCounts;
  /** Sony's progress percentage (weighted by trophy points), 0 to 100. */
  progress?: number;
  /** Date of the most recent trophy earned. */
  lastTrophyAt?: string;
  /** Last time the game was played, from the PSN game list. */
  lastPlayedAt?: string;
  hasTrophyGroups?: boolean;
  /** Ids of earned trophies, so manual ticks can be checked without loading the game file. */
  earnedIds?: number[];
}

export interface TitlesFile {
  schemaVersion: 1;
  /** When trophy data was last fetched successfully (ISO 8601). Null if never. */
  syncedAt: string | null;
  status: SyncStatus;
  /** True when the data came from the fixture files (tests and local development). */
  fixture?: boolean;
  profile: {
    onlineId: string;
    trophyLevel?: number;
    earned?: GradeCounts;
  };
  games: TrackedGame[];
}

export interface TrophyGroupInfo {
  /** "default" for the base game, "001", "002" and so on for DLC. */
  id: string;
  name: string;
  iconUrl?: string;
  defined: GradeCounts;
}

export interface TrophyInfo {
  id: number;
  groupId: string;
  name: string;
  detail: string;
  grade: Grade;
  hidden: boolean;
  iconUrl?: string;
  earned: boolean;
  earnedAt?: string;
  /** Percentage of players who have it, for example 12.3. */
  rarity?: number;
  /** For trophies that count something (PS5 only), the target value. */
  progressTarget?: number;
}

export interface GameTrophiesFile {
  schemaVersion: 1;
  npCommunicationId: string;
  name: string;
  platform: string;
  syncedAt: string;
  groups: TrophyGroupInfo[];
  trophies: TrophyInfo[];
}
