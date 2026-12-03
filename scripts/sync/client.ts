import type {
  TitleThinTrophy,
  TitleTrophyGroupsResponse,
  TrophyCounts,
  TrophyTitle,
  UserThinTrophy,
} from 'psn-api';

export type NpServiceName = 'trophy' | 'trophy2';

/** One entry of the PSN game list (games started on PS4 or PS5). */
export interface PlayedGame {
  titleId: string;
  name: string;
  imageUrl?: string;
  lastPlayedDateTime?: string;
}

export interface ProfileSummary {
  trophyLevel?: number;
  earned?: TrophyCounts;
}

/**
 * Everything the sync needs from Sony. The real implementation wraps psn-api
 * (psn-client.ts); tests and the CI dry run use fixture files (fixture-client.ts).
 */
export interface PsnClient {
  /** Every trophy list on the account, all pages. */
  getUserTitles(): Promise<TrophyTitle[]>;
  /** Games played on PS4 and PS5, with cover art and last played date. */
  getPlayedGames(): Promise<PlayedGame[]>;
  /** Maps game title ids (CUSA..., PPSA...) to trophy list ids (NPWR...). */
  mapTitleIds(titleIds: string[]): Promise<Map<string, string[]>>;
  getProfileSummary(): Promise<ProfileSummary>;
  getTrophyGroups(npCommunicationId: string, service: NpServiceName): Promise<TitleTrophyGroupsResponse>;
  getTitleTrophies(npCommunicationId: string, service: NpServiceName): Promise<TitleThinTrophy[]>;
  getEarnedTrophies(npCommunicationId: string, service: NpServiceName): Promise<UserThinTrophy[]>;
}

/** Thrown when Sony rejects the NPSSO token (expired or wrong). */
export class AuthError extends Error {
  name = 'AuthError';
}
