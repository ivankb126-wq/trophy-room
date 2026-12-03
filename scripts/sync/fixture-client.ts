import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  TitleThinTrophy,
  TitleTrophyGroupsResponse,
  TrophyTitle,
  UserThinTrophy,
} from 'psn-api';
import type { PlayedGame, ProfileSummary, PsnClient } from './client.ts';

interface FixtureTitle {
  groups: TitleTrophyGroupsResponse;
  trophies: TitleThinTrophy[];
  earned: UserThinTrophy[];
}

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T;
}

/**
 * Reads made-up PSN responses from a folder, in the same shape psn-api returns.
 * Used by the unit tests and the CI dry run, so no token is needed.
 */
export function createFixtureClient(dir: string): PsnClient {
  return {
    getUserTitles: () => readJson<TrophyTitle[]>(join(dir, 'user-titles.json')),
    getPlayedGames: () => readJson<PlayedGame[]>(join(dir, 'played-games.json')),
    async mapTitleIds(titleIds) {
      const all = await readJson<Record<string, string[]>>(join(dir, 'title-id-map.json'));
      return new Map(titleIds.filter((id) => all[id]).map((id) => [id, all[id]!]));
    },
    getProfileSummary: () => readJson<ProfileSummary>(join(dir, 'profile-summary.json')),
    async getTrophyGroups(id) {
      return (await readJson<FixtureTitle>(join(dir, 'titles', `${id}.json`))).groups;
    },
    async getTitleTrophies(id) {
      return (await readJson<FixtureTitle>(join(dir, 'titles', `${id}.json`))).trophies;
    },
    async getEarnedTrophies(id) {
      return (await readJson<FixtureTitle>(join(dir, 'titles', `${id}.json`))).earned;
    },
  };
}
